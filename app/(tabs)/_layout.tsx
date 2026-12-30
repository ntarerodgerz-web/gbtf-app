import { View } from "react-native";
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
    <View style={{ flex: 1, backgroundColor: colors.primary }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.border },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: translate("home") || "Home",
            tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="about"
          options={{
            href: guest ? undefined : null,
            title: translate("about") || "About",
            tabBarIcon: ({ color, size }) => <Ionicons name="information-circle" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="updates"
          options={{
            href: guest ? undefined : null,
            title: translate("updates") || "Updates",
            tabBarIcon: ({ color, size }) => <Ionicons name="newspaper" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="events"
          options={{
            href: guest ? undefined : null,
            title: translate("events") || "Events",
            tabBarIcon: ({ color, size }) => <Ionicons name="calendar" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="more"
          options={{
            href: guest ? undefined : null,
            title: translate("more") || "More",
            tabBarIcon: ({ color, size }) => <Ionicons name="ellipsis-horizontal" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="reports"
          options={{
            href: user ? undefined : null,
            title: translate("reports") || "Reports",
            tabBarIcon: ({ color, size }) => <Ionicons name="document-text" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="create"
          options={{
            href: user ? undefined : null,
            title: translate("create") || "Create",
            tabBarIcon: ({ color, size }) => <Ionicons name="add-circle" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="resources"
          options={{
            href: user ? undefined : null,
            title: translate("resources") || "Resources",
            tabBarIcon: ({ color, size }) => <Ionicons name="folder" size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            href: user ? undefined : null,
            title: translate("profile") || "Profile",
            tabBarIcon: ({ color, size }) => <Ionicons name="person" size={size} color={color} />,
          }}
        />
      </Tabs>
    </View>
  );
}
