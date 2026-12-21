import React, { useEffect, useState } from "react";
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, CONFIG } from "../config";
import { useAuth } from "../context/AuthContext";
import { fetchMyProfile } from "../services/api";

export default function ProfileScreen() {
  const { user, token, signInWithGoogle, signOut, deleteAccount } = useAuth();
  const [postCount, setPostCount] = useState(0);

  useEffect(() => {
    if (!token) {
      setPostCount(0);
      return;
    }
    fetchMyProfile(token)
      .then((res) => setPostCount(res.posts.length))
      .catch(() => {});
  }, [token]);

  const confirmDelete = () => {
    Alert.alert(
      "Delete Account",
      "This permanently deletes your account and all memes you uploaded. Continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Permanently",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteAccount();
              Alert.alert("Deleted", "Your account and uploads were removed.");
            } catch (err) {
              Alert.alert(
                "Error",
                err instanceof Error ? err.message : "Could not delete account."
              );
            }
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
      <Text style={styles.title}>Profile &amp; Settings</Text>

      <View style={styles.card}>
        {user ? (
          <>
            <View style={styles.userRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {(user.name || "U")[0].toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.userName}>{user.name}</Text>
                <Text style={styles.userEmail}>{user.email}</Text>
                <Text style={styles.userStat}>{postCount} uploaded memes</Text>
              </View>
            </View>
            <TouchableOpacity style={styles.outlineBtn} onPress={signOut}>
              <Text style={styles.outlineBtnText}>Sign Out</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Text style={styles.cardTitle}>Sign in to Post &amp; Like</Text>
            <Text style={styles.cardDesc}>
              Use Google Sign-In to upload memes to the feed and manage your
              creator profile.
            </Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={signInWithGoogle}>
              <Ionicons name="logo-google" size={18} color="#fff" />
              <Text style={styles.primaryBtnText}>Sign in with Google</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Community &amp; Links</Text>
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL(CONFIG.WHATSAPP_COMMUNITY_URL)}
        >
          <Ionicons name="logo-whatsapp" size={20} color={COLORS.success} />
          <Text style={styles.linkText}>Join WhatsApp Community</Text>
          <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL(CONFIG.PRIVACY_POLICY_URL)}
        >
          <Ionicons
            name="shield-checkmark-outline"
            size={20}
            color={COLORS.accentLight}
          />
          <Text style={styles.linkText}>Privacy Policy</Text>
          <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
        </TouchableOpacity>
      </View>

      {user && (
        <TouchableOpacity style={styles.dangerBtn} onPress={confirmDelete}>
          <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
          <Text style={styles.dangerBtnText}>Delete Account &amp; Data</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bgPrimary },
  title: { color: COLORS.textPrimary, fontSize: 22, fontWeight: "800" },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  userRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.accent,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: { color: "#fff", fontSize: 20, fontWeight: "800" },
  userName: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "800" },
  userEmail: { color: COLORS.textSecondary, fontSize: 13 },
  userStat: { color: COLORS.accentLight, fontSize: 12, marginTop: 2, fontWeight: "600" },
  cardTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "700" },
  cardDesc: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 19 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: COLORS.accent,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  outlineBtn: {
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
  },
  outlineBtnText: { color: COLORS.textSecondary, fontWeight: "700" },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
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
