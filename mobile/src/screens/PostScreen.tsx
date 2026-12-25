import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, UPLOAD_CATEGORIES } from "../config";
import VideoClipPlayer from "../components/VideoClipPlayer";
import { addLocalPost, getLocalProfile } from "../services/localStore";

export default function PostScreen({
  onPublished,
}: {
  onPublished: () => void;
}) {
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("Trending");
  const [saving, setSaving] = useState(false);

  const pickVideo = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        "Permission Needed",
        "Allow media library access to pick a meme video."
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"],
      quality: 0.9,
    });

    if (!result.canceled && result.assets[0]) {
      setVideoUri(result.assets[0].uri);
    }
  };

  const handleSave = async () => {
    if (!videoUri) {
      Alert.alert("Select a Video", "Pick a meme clip from your phone first.");
      return;
    }
    if (title.trim().length < 2) {
      Alert.alert("Add a Title", "Enter a title for this meme clip.");
      return;
    }

    setSaving(true);
    try {
      const profile = await getLocalProfile();
      await addLocalPost({
        sourceUri: videoUri,
        title: title.trim(),
        category,
        authorName: profile.name,
      });
      setVideoUri(null);
      setTitle("");
      Alert.alert("Saved Locally!", "Your meme clip is now in your offline feed.");
      onPublished();
    } catch (err) {
      Alert.alert(
        "Save Failed",
        err instanceof Error ? err.message : "Could not save meme locally."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
    >
      <Text style={styles.headerTitle}>Add Local Meme Clip</Text>
      <Text style={styles.headerSub}>
        Saved directly on your phone — works 100% offline, no login needed
      </Text>

      <TouchableOpacity style={styles.pickerBox} onPress={pickVideo}>
        {videoUri ? (
          <VideoClipPlayer
            uri={videoUri}
            style={styles.previewVideo}
            shouldPlay
            loop
            nativeControls
          />
        ) : (
          <View style={styles.pickerEmpty}>
            <Ionicons name="videocam-outline" size={44} color={COLORS.accentLight} />
            <Text style={styles.pickerText}>Tap to Pick Video from Phone</Text>
            <Text style={styles.pickerHint}>MP4 / MOV • Stored locally</Text>
          </View>
        )}
      </TouchableOpacity>

      <Text style={styles.label}>Meme Title</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. Funny Reaction Green Screen Template"
        placeholderTextColor={COLORS.textMuted}
        value={title}
        onChangeText={setTitle}
        maxLength={120}
      />

      <Text style={styles.label}>Category</Text>
      <View style={styles.catGrid}>
        {UPLOAD_CATEGORIES.map((cat) => {
          const active = cat === category;
          return (
            <TouchableOpacity
              key={cat}
              style={[styles.catChip, active && styles.catChipActive]}
              onPress={() => setCategory(cat)}
            >
              <Text
                style={[styles.catChipText, active && styles.catChipTextActive]}
              >
                {cat}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <TouchableOpacity
        style={[styles.publishBtn, saving && { opacity: 0.65 }]}
        disabled={saving}
        onPress={handleSave}
      >
        {saving ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Ionicons name="save-outline" size={20} color="#fff" />
            <Text style={styles.publishBtnText}>Save to Local Feed</Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bgPrimary },
  headerTitle: { color: COLORS.textPrimary, fontSize: 22, fontWeight: "800" },
  headerSub: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    marginTop: 4,
    marginBottom: 16,
  },
  pickerBox: {
    height: 220,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: COLORS.accent,
    backgroundColor: COLORS.bgCard,
    overflow: "hidden",
    marginBottom: 18,
  },
  pickerEmpty: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  pickerText: { color: COLORS.textPrimary, fontWeight: "700", fontSize: 15 },
  pickerHint: { color: COLORS.textMuted, fontSize: 12 },
  previewVideo: { width: "100%", height: "100%", backgroundColor: "#000" },
  label: {
    color: COLORS.textPrimary,
    fontWeight: "700",
    fontSize: 13.5,
    marginBottom: 8,
  },
  input: {
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: COLORS.textPrimary,
    fontSize: 14,
    marginBottom: 18,
  },
  catGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 24,
  },
  catChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  catChipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  catChipText: { color: COLORS.textSecondary, fontSize: 12.5, fontWeight: "600" },
  catChipTextActive: { color: "#fff" },
  publishBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: COLORS.success,
    paddingVertical: 15,
    borderRadius: 14,
  },
  publishBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
