import { Platform, Vibration } from "react-native";
import Constants from "expo-constants";
import { api } from "./api";

const CHANNEL = "gbtf-updates";
const LOCAL = "local-announcement";

export function isExpoGo() {
  return Constants.appOwnership === "expo" || Constants.executionEnvironment === "storeClient";
}

// Expo Go on Android cannot load the notifications module cleanly.
export function notificationsSupported() {
  return Platform.OS !== "web" && !(Platform.OS === "android" && isExpoGo());
}

const listeners = new Set<() => void>();
const heard = new Set<string>();

export function onAnnouncementPush(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function prepare() {
  const Notifications = await import("expo-notifications");
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const local = notification.request.content.data?.source === LOCAL;
      return {
        shouldShowAlert: !local,
        shouldPlaySound: true,
        shouldSetBadge: !local,
        shouldShowBanner: !local,
        shouldShowList: !local,
      };
    },
  });
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: "GBTF updates",
      importance: Notifications.AndroidImportance.HIGH,
      enableVibrate: true,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#9111FF",
    });
  }
  return Notifications;
}

async function allowed(Notifications: typeof import("expo-notifications")) {
  const permissions = await Notifications.getPermissionsAsync();
  if (permissions.status === "granted") return true;
  if (!permissions.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).status === "granted";
}

let watching = false;

export async function registerPushNotifications(accessToken: string) {
  if (Platform.OS === "web" || isExpoGo()) {
    await api.registerDevice(accessToken, { platform: Platform.OS, pushToken: null });
    return { granted: false, pushToken: null, expoGo: Platform.OS !== "web" };
  }

  const Device = await import("expo-device");
  const Notifications = await prepare();
  if (!watching) {
    watching = true;
    Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as { category?: string; entityId?: string; source?: string } | undefined;
      if (data?.category !== "announcements" || data.source === LOCAL) return;
      if (data.entityId) heard.add(data.entityId);
      listeners.forEach((listener) => listener());
    });
  }
  const granted = await allowed(Notifications);
  let pushToken: string | null = null;
  if (granted && Device.isDevice) {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    // Without push credentials the app still alerts while it is open.
    pushToken = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined).then((token) => token.data, () => null);
  }
  await api.registerDevice(accessToken, { platform: Platform.OS, pushToken });
  return { granted, pushToken, expoGo: false };
}

// A short two-note chime for browsers.
let audio: AudioContext | null = null;
function chime() {
  const Context = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return;
  audio ??= new Context();
  const context = audio;
  const play = () => {
    [880, 1318.5].forEach((frequency, index) => {
      const start = context.currentTime + index * 0.16;
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.type = "sine";
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
      tone.connect(gain).connect(context.destination);
      tone.start(start);
      tone.stop(start + 0.65);
    });
  };
  if (context.state === "running") play();
  else context.resume().then(play, () => undefined);
}

// Plays the alert tone when an announcement pops up inside the app.
export async function playAnnouncementTone(item: { id: string; title: string; body: string }) {
  if (heard.has(item.id)) return;
  heard.add(item.id);
  try {
    if (Platform.OS === "web") {
      chime();
      return;
    }
    if (notificationsSupported()) {
      const Notifications = await prepare();
      if (await allowed(Notifications)) {
        await Notifications.scheduleNotificationAsync({
          content: { title: item.title, body: item.body.slice(0, 160), sound: "default", data: { source: LOCAL, entityType: "Announcement", entityId: item.id } },
          trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
        });
        return;
      }
    }
    Vibration.vibrate(Platform.OS === "android" ? [0, 200, 120, 200] : 200);
  } catch {
    // The pop-up still shows without a tone.
  }
}
