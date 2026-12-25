import React, { useState } from "react";
import {
  Platform,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "./src/config";
import { AuthProvider } from "./src/context/AuthContext";
import FeedScreen from "./src/screens/FeedScreen";
import LibraryScreen from "./src/screens/LibraryScreen";
import SfxScreen from "./src/screens/SfxScreen";
import PostScreen from "./src/screens/PostScreen";
import ProfileScreen from "./src/screens/ProfileScreen";

type TabKey = "feed" | "library" | "post" | "sfx" | "profile";

const TABS: {
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: "feed", label: "Feed", icon: "flame" },
  { key: "library", label: "Clips", icon: "film" },
  { key: "post", label: "Post", icon: "add-circle" },
  { key: "sfx", label: "SFX", icon: "musical-notes" },
  { key: "profile", label: "Profile", icon: "person" },
];

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.errorBox}>
          <Text style={styles.errorTitle}>Something went wrong</Text>
          <Text style={styles.errorMsg}>{this.state.error.message}</Text>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [tab, setTab] = useState<TabKey>("library");

  return (
    <AppErrorBoundary>
      <AuthProvider>
        <View style={styles.root}>
          <StatusBar style="light" />
          <View style={styles.content}>
            {tab === "feed" && (
              <FeedScreen onGoToPost={() => setTab("post")} />
            )}
            {tab === "library" && <LibraryScreen />}
            {tab === "post" && (
              <PostScreen onPublished={() => setTab("feed")} />
            )}
            {tab === "sfx" && <SfxScreen />}
            {tab === "profile" && <ProfileScreen />}
          </View>

          <View style={styles.tabBar}>
            {TABS.map((t) => {
              const active = tab === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  style={styles.tabItem}
                  onPress={() => setTab(t.key)}
                >
                  <Ionicons
                    name={t.icon}
                    size={t.key === "post" ? 28 : 22}
                    color={active ? COLORS.accentLight : COLORS.textMuted}
                  />
                  <Text
                    style={[
                      styles.tabLabel,
                      active && { color: COLORS.accentLight, fontWeight: "700" },
                    ]}
                  >
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </AuthProvider>
    </AppErrorBoundary>
  );
}

const TOP_INSET =
  Platform.OS === "ios" ? 54 : (RNStatusBar.currentHeight ?? 24);
const BOTTOM_INSET = Platform.OS === "ios" ? 24 : 10;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgPrimary,
    paddingTop: TOP_INSET,
  },
  content: { flex: 1 },
  tabBar: {
    flexDirection: "row",
    backgroundColor: COLORS.bgSecondary,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 8,
    paddingBottom: BOTTOM_INSET,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  tabLabel: { fontSize: 11, color: COLORS.textMuted },
  errorBox: {
    flex: 1,
    backgroundColor: COLORS.bgPrimary,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  errorTitle: {
    color: "#f87171",
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 8,
  },
  errorMsg: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: "center",
  },
});
