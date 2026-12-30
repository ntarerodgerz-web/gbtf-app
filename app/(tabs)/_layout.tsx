import { Platform, View } from "react-native";
import { Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors } from "../../src/theme";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore } from "../../src/store/locale";

export default function TabsLayout() {
  const user = useAuthStore((state) => state.user);
  const translate = useLocaleStore((state) => state.t);
  const guest = !user;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          tabBarLabelStyle: { fontSize: 11, fontWeight: "500" },
          tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.border, ...(Platform.OS === "web" ? { height: 60, paddingBottom: 6 } : {}) },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: translate("home") || "Home",
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "home" : "home-outline"} size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="about"
          options={{
            href: guest ? undefined : null,
            title: translate("about") || "About",
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "information-circle" : "information-circle-outline"} size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="updates"
          options={{
            href: guest ? undefined : null,
            title: translate("updates") || "Updates",
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "newspaper" : "newspaper-outline"} size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="events"
          options={{
            href: guest ? undefined : null,
            title: translate("events") || "Events",
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "calendar" : "calendar-outline"} size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="more"
          options={{
            href: guest ? undefined : null,
            title: translate("more") || "More",
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "ellipsis-horizontal" : "ellipsis-horizontal-outline"} size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="reports"
          options={{
            href: user ? undefined : null,
            title: translate("reports") || "Reports",
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "document-text" : "document-text-outline"} size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="create"
          options={{
            href: user ? undefined : null,
            title: translate("create") || "Create",
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "add-circle" : "add-circle-outline"} size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="resources"
          options={{
            href: user ? undefined : null,
            title: translate("resources") || "Resources",
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "folder" : "folder-outline"} size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            href: user ? undefined : null,
            title: translate("profile") || "Profile",
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "person" : "person-outline"} size={22} color={color} />,
          }}
        />
      </Tabs>
    </View>
  );
}
