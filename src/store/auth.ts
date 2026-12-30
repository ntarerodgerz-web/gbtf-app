import { create } from "zustand";
import { api, pauseOfflineQueue, setRefreshAccessToken, type SessionUser } from "../lib/api";
import { deleteStoredValue, getStoredValue, setStoredValue } from "../lib/storage";

const ACCESS_KEY = "gbtf.access";
const REFRESH_KEY = "gbtf.refresh";

let refreshInFlight: Promise<string | null> | null = null;

type AuthState = {
  ready: boolean;
  user: SessionUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  demoLogin: (role: string) => Promise<void>;
  register: (body: { email: string; password: string; firstName: string; lastName: string; phone?: string }) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  ready: false,
  user: null,
  accessToken: null,
  refreshToken: null,
  async hydrate() {
    try {
      const accessToken = await getStoredValue(ACCESS_KEY);
      const refreshToken = await getStoredValue(REFRESH_KEY);
      if (!accessToken && !refreshToken) {
        set({ ready: true });
        return;
      }
      if (accessToken) {
        try {
          const user = await api.me(accessToken);
          set({
            ready: true,
            user,
            accessToken: useAuthStore.getState().accessToken ?? accessToken,
            refreshToken,
          });
          return;
        } catch {
          // Access tokens expire after 15 minutes; recover with the stored refresh token.
        }
      }
      if (!refreshToken) {
        throw new Error("Sign in is required.");
      }
      const result = await api.refresh(refreshToken);
      await setStoredValue(ACCESS_KEY, result.accessToken);
      set({ ready: true, user: result.user, accessToken: result.accessToken, refreshToken });
    } catch {
      await deleteStoredValue(ACCESS_KEY);
      await deleteStoredValue(REFRESH_KEY);
      set({ ready: true, user: null, accessToken: null, refreshToken: null });
    }
  },
  async login(email, password) {
    const result = await api.login(email, password);
    await setStoredValue(ACCESS_KEY, result.accessToken);
    await setStoredValue(REFRESH_KEY, result.refreshToken);
    set({ user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken });
  },
  async demoLogin(role) {
    const result = await api.demoLogin(role);
    const previous = get().refreshToken;
    if (previous) api.logout(previous).catch(() => undefined);
    await setStoredValue(ACCESS_KEY, result.accessToken);
    await setStoredValue(REFRESH_KEY, result.refreshToken);
    set({ user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken });
  },
  async register(body) {
    const result = await api.register(body);
    await setStoredValue(ACCESS_KEY, result.accessToken);
    await setStoredValue(REFRESH_KEY, result.refreshToken);
    set({ user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken });
  },
  async refreshUser() {
    const accessToken = get().accessToken;
    if (!accessToken) return;
    try {
      const user = await api.me(accessToken);
      set({ user });
    } catch {
      // Keep the current session if a profile refresh fails.
    }
  },
  async logout() {
    const refreshToken = get().refreshToken;
    if (refreshToken) {
      await api.logout(refreshToken).catch(() => undefined);
    }
    await deleteStoredValue(ACCESS_KEY);
    await deleteStoredValue(REFRESH_KEY);
    set({ user: null, accessToken: null, refreshToken: null });
  },
}));

async function refreshSession() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = useAuthStore.getState().refreshToken ?? (await getStoredValue(REFRESH_KEY));
    if (!refreshToken) return null;
    try {
      const result = await api.refresh(refreshToken);
      await setStoredValue(ACCESS_KEY, result.accessToken);
      useAuthStore.setState({
        user: result.user,
        accessToken: result.accessToken,
        refreshToken,
      });
      return result.accessToken;
    } catch {
      await deleteStoredValue(ACCESS_KEY);
      await deleteStoredValue(REFRESH_KEY);
      useAuthStore.setState({ user: null, accessToken: null, refreshToken: null });
      return null;
    }
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

setRefreshAccessToken(refreshSession);

// Sample data from a demo account must never be sent later under a real account.
useAuthStore.subscribe((state) => pauseOfflineQueue(Boolean(state.user?.isDemo)));
