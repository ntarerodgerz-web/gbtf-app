import { Platform } from "react-native";
import Constants from "expo-constants";
import { api } from "./api";

export function isExpoGo() {
  return Constants.appOwnership === "expo" || Constants.executionEnvironment === "storeClient";
}

export async function registerPushNotifications(accessToken: string) {
  if (Platform.OS === "web" || isExpoGo()) {
    await api.registerDevice(accessToken, { platform: Platform.OS, pushToken: null });
    return { granted: false, pushToken: null, expoGo: Platform.OS !== "web" };
  }

  const Device = await import("expo-device");
  const Notifications = await import("expo-notifications");

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("gbtf-updates", {
      name: "GBTF updates",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#9111FF",
    });
  }
  const permissions = await Notifications.getPermissionsAsync();
  let status = permissions.status;
  if (status !== "granted") {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  let pushToken: string | null = null;
  if (status === "granted" && Device.isDevice) {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    pushToken = token.data;
  }
  await api.registerDevice(accessToken, { platform: Platform.OS, pushToken });
  return { granted: status === "granted", pushToken, expoGo: false };
}
