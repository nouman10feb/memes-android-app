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
  ACCOUNT_DAILY_DOWNLOAD_LIMIT,
  clearAllLocalData,
  createLocalAccount,
  getDownloadQuota,
  getLocalPosts,
  getLocalProfile,
  getOfflineDownloads,
  GUEST_DAILY_DOWNLOAD_LIMIT,
  removeOfflineDownload,
  signOutLocalAccount,
  type DownloadQuotaStatus,
  type LocalProfile,
  type OfflineDownload,
} from "../services/localStore";
import { shareMediaFile } from "../services/downloader";

export default function ProfileScreen() {
  const [profile, setProfile] = useState<LocalProfile>({
    name: "Creator",
    hasAccount: false,
  });
  const [nameInput, setNameInput] = useState("Creator");
  const [emailInput, setEmailInput] = useState("");
  const [quota, setQuota] = useState<DownloadQuotaStatus | null>(null);
  const [postCount, setPostCount] = useState(0);
  const [downloads, setDownloads] = useState<OfflineDownload[]>([]);

  const loadAll = useCallback(async () => {
    const [p, q, posts, dls] = await Promise.all([
      getLocalProfile(),
      getDownloadQuota(),
      getLocalPosts(),
      getOfflineDownloads(),
    ]);
    setProfile(p);
    setNameInput(p.name);
    setEmailInput(p.email || "");
    setQuota(q);
    setPostCount(posts.length);
    setDownloads(dls);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateAccount = async () => {
    const cleanName = nameInput.trim();
    const cleanEmail = emailInput.trim();
    if (cleanName.length < 2) {
      Alert.alert("Name Required", "Please enter your creator name.");
      return;
    }
    if (!cleanEmail.includes("@") || !cleanEmail.includes(".")) {
      Alert.alert("Valid Email Required", "Enter a valid email to unlock 3x quota.");
      return;
    }
    await createLocalAccount(cleanName, cleanEmail);
    await loadAll();
    Alert.alert(
      "3x Quota Unlocked!",
      `Your daily download limit is now ${ACCOUNT_DAILY_DOWNLOAD_LIMIT} downloads/day (3x).`
    );
  };

  const handleSignOut = async () => {
    await signOutLocalAccount();
    await loadAll();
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

  const pct = quota
    ? Math.min(100, Math.round((quota.used / quota.limit) * 100))
    : 0;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
    >
      <Text style={styles.title}>Account &amp; Offline Downloads</Text>

      {/* Daily Download Quota & 3x Account Card */}
      <View
        style={[
          styles.card,
          profile.hasAccount && { borderColor: "rgba(37, 211, 102, 0.5)" },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Daily Download Quota</Text>
          <View
            style={[
              styles.tierBadge,
              profile.hasAccount && { backgroundColor: "rgba(37,211,102,0.18)" },
            ]}
          >
            <Text
              style={[
                styles.tierBadgeText,
                profile.hasAccount && { color: "#4ade80" },
              ]}
            >
              {profile.hasAccount
                ? `3x Account (${ACCOUNT_DAILY_DOWNLOAD_LIMIT}/day)`
                : `Guest (${GUEST_DAILY_DOWNLOAD_LIMIT}/day)`}
            </Text>
          </View>
        </View>

        {quota && (
          <>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${pct}%` }]} />
            </View>
            <Text style={styles.statLine}>
              Used {quota.used} of {quota.limit} today • {quota.remaining}{" "}
              remaining ({postCount} local posts • {downloads.length} saved)
            </Text>
          </>
        )}

        {profile.hasAccount ? (
          <View style={{ gap: 10, marginTop: 4 }}>
            <View style={styles.accountBox}>
              <Ionicons name="checkmark-circle" size={22} color="#4ade80" />
              <View style={{ flex: 1 }}>
                <Text style={styles.accountName}>{profile.name}</Text>
                <Text style={styles.accountEmail}>{profile.email}</Text>
              </View>
            </View>
            <TouchableOpacity style={styles.outlineBtn} onPress={handleSignOut}>
              <Text style={styles.outlineBtnText}>Switch Back to Guest</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 10, marginTop: 4 }}>
            <Text style={styles.emptyText}>
              Create a free local account to immediately unlock{" "}
              <Text style={{ color: "#4ade80", fontWeight: "700" }}>
                3x more downloads ({ACCOUNT_DAILY_DOWNLOAD_LIMIT}/day)
              </Text>
              . Stored locally on your device.
            </Text>
            <TextInput
              style={styles.input}
              value={nameInput}
              onChangeText={setNameInput}
              placeholder="Creator Name"
              placeholderTextColor={COLORS.textMuted}
            />
            <TextInput
              style={styles.input}
              value={emailInput}
              onChangeText={setEmailInput}
              placeholder="Email Address"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <TouchableOpacity
              style={styles.unlockBtn}
              onPress={handleCreateAccount}
            >
              <Ionicons name="rocket-outline" size={18} color="#fff" />
              <Text style={styles.unlockBtnText}>
                Create Account &amp; Unlock 3x Quota
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Offline Downloads */}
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
                  {item.type.toUpperCase()} • Stored on device (0 quota to reuse)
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

      {/* Privacy, Legal & Support */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Privacy, Legal &amp; Support</Text>
        <Text style={styles.emptyText}>
          Your local account, posts, and offline downloads stay 100% on your
          device. This app does not collect or sell personal data.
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
          <Ionicons name="flag-outline" size={19} color={COLORS.accentLight} />
          <Text style={styles.linkText}>Copyright / DMCA Removal</Text>
          <Ionicons name="open-outline" size={16} color={COLORS.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL("mailto:contact@memes-download.com")}
        >
          <Ionicons name="mail-outline" size={19} color={COLORS.success} />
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
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "700" },
  tierBadge: {
    backgroundColor: "rgba(124,58,237,0.22)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tierBadgeText: { color: COLORS.accentLight, fontSize: 11, fontWeight: "800" },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: COLORS.bgSecondary,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: COLORS.success,
    borderRadius: 999,
  },
  input: {
    backgroundColor: COLORS.bgSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  unlockBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: COLORS.success,
    paddingVertical: 12,
    borderRadius: 10,
  },
  unlockBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  accountBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: COLORS.bgSecondary,
  },
  accountName: { color: COLORS.textPrimary, fontWeight: "700", fontSize: 14 },
  accountEmail: { color: COLORS.textSecondary, fontSize: 12 },
  outlineBtn: {
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
  },
  outlineBtnText: { color: COLORS.textSecondary, fontWeight: "700", fontSize: 13 },
  statLine: { color: COLORS.accentLight, fontSize: 12, fontWeight: "600" },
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
