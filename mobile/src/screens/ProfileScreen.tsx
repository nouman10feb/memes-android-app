import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, CONFIG } from "../config";
import {
  clearAllLocalData,
  getLocalPosts,
  getLocalProfile,
  getOfflineDownloads,
  removeOfflineDownload,
  saveLocalProfile,
  type OfflineDownload,
} from "../services/localStore";
import { shareMediaFile } from "../services/downloader";

export default function ProfileScreen() {
  const [name, setName] = useState("Creator");
  const [savedBanner, setSavedBanner] = useState(false);
  const [postCount, setPostCount] = useState(0);
  const [downloads, setDownloads] = useState<OfflineDownload[]>([]);

  const loadAll = useCallback(async () => {
    const [profile, posts, dls] = await Promise.all([
      getLocalProfile(),
      getLocalPosts(),
      getOfflineDownloads(),
    ]);
    setName(profile.name);
    setPostCount(posts.length);
    setDownloads(dls);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveName = async () => {
    const trimmed = name.trim() || "Creator";
    setName(trimmed);
    await saveLocalProfile({ name: trimmed });
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 1800);
  };

  const handleClearAll = () => {
    Alert.alert(
      "Clear Local Storage",
      "Remove all local posts and offline cached downloads from this device?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: async () => {
            await clearAllLocalData();
            await loadAll();
            Alert.alert("Cleared", "Local storage has been reset.");
          },
        },
      ]
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
    >
      <Text style={styles.title}>Local Manager &amp; Downloads</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Creator Name (Local Only)</Text>
        <View style={styles.nameRow}>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Your creator name"
            placeholderTextColor={COLORS.textMuted}
          />
          <TouchableOpacity style={styles.saveBtn} onPress={handleSaveName}>
            <Text style={styles.saveBtnText}>
              {savedBanner ? "Saved!" : "Save"}
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.statLine}>
          {postCount} local posts • {downloads.length} offline saved files
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          Offline Downloads ({downloads.length})
        </Text>
        {downloads.length === 0 ? (
          <Text style={styles.emptyText}>
            No files saved offline yet. Tap &ldquo;Save MP4&rdquo; on any clip or
            &ldquo;Use&rdquo; on any SFX to keep it offline here.
          </Text>
        ) : (
          downloads.map((item) => (
            <View key={item.id} style={styles.dlRow}>
              <Ionicons
                name={item.type === "sfx" ? "musical-note" : "film"}
                size={18}
                color={COLORS.accentLight}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.dlTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.dlMeta}>
                  {item.type.toUpperCase()} • Stored on device
                </Text>
              </View>
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() =>
                  shareMediaFile(
                    item.localUri,
                    item.title,
                    item.type === "sfx" ? "mp3" : "mp4",
                    item.type,
                    item.id
                  )
                }
              >
                <Ionicons name="share-outline" size={18} color={COLORS.success} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={async () => {
                  const updated = await removeOfflineDownload(item.id);
                  setDownloads(updated);
                }}
              >
                <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
              </TouchableOpacity>
            </View>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Privacy, Legal &amp; Support</Text>
        <Text style={styles.emptyText}>
          Your creator name, local posts, and offline downloads stay 100% on
          your device. This app does not require sign-in and does not collect or
          sell personal data.
        </Text>
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL(CONFIG.PRIVACY_POLICY_URL)}
        >
          <Ionicons
            name="shield-checkmark-outline"
            size={19}
            color={COLORS.accentLight}
          />
          <Text style={styles.linkText}>Privacy Policy</Text>
          <Ionicons name="open-outline" size={16} color={COLORS.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL("https://www.memes-download.com/terms")}
        >
          <Ionicons
            name="document-text-outline"
            size={19}
            color={COLORS.accentLight}
          />
          <Text style={styles.linkText}>Terms of Service</Text>
          <Ionicons name="open-outline" size={16} color={COLORS.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL("https://www.memes-download.com/dmca")}
        >
          <Ionicons
            name="flag-outline"
            size={19}
            color={COLORS.accentLight}
          />
          <Text style={styles.linkText}>Copyright / DMCA Removal</Text>
          <Ionicons name="open-outline" size={16} color={COLORS.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL("mailto:contact@memes-download.com")}
        >
          <Ionicons
            name="mail-outline"
            size={19}
            color={COLORS.success}
          />
          <Text style={styles.linkText}>Contact Support</Text>
          <Ionicons name="open-outline" size={16} color={COLORS.textMuted} />
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.dangerBtn} onPress={handleClearAll}>
        <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
        <Text style={styles.dangerBtnText}>Clear All Local Posts &amp; Cache</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bgPrimary },
  title: { color: COLORS.textPrimary, fontSize: 21, fontWeight: "800" },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  cardTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "700" },
  nameRow: { flexDirection: "row", gap: 8 },
  input: {
    flex: 1,
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  saveBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 16,
    justifyContent: "center",
    borderRadius: 10,
  },
  saveBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  statLine: { color: COLORS.accentLight, fontSize: 12.5, fontWeight: "600" },
  emptyText: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 19 },
  dlRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  dlTitle: { color: COLORS.textPrimary, fontWeight: "600", fontSize: 13.5 },
  dlMeta: { color: COLORS.textMuted, fontSize: 11, marginTop: 1 },
  iconBtn: { padding: 6 },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  linkText: { flex: 1, color: COLORS.textPrimary, fontSize: 14, fontWeight: "600" },
  dangerBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.45)",
    backgroundColor: "rgba(239,68,68,0.08)",
  },
  dangerBtnText: { color: COLORS.danger, fontWeight: "700", fontSize: 14 },
});
