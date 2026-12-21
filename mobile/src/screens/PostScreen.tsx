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
import { ResizeMode, Video } from "expo-av";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, UPLOAD_CATEGORIES } from "../config";
import { useAuth } from "../context/AuthContext";
import { uploadMemePost } from "../services/api";

export default function PostScreen({
  onPublished,
}: {
  onPublished: () => void;
}) {
  const { user, token, signInWithGoogle } = useAuth();
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [fileName, setFileName] = useState("meme.mp4");
  const [mimeType, setMimeType] = useState("video/mp4");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("Trending");
  const [uploading, setUploading] = useState(false);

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
      quality: 0.85,
      videoMaxDuration: 45,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setVideoUri(asset.uri);
      setFileName(asset.fileName || "meme.mp4");
      setMimeType(asset.mimeType || "video/mp4");
    }
  };

  const handlePublish = async () => {
    if (!token) {
      await signInWithGoogle();
      return;
    }
    if (!videoUri) {
      Alert.alert("Select a Video", "Pick an MP4 meme clip first.");
      return;
    }
    if (title.trim().length < 3) {
      Alert.alert("Add a Title", "Enter a title (at least 3 characters).");
      return;
    }

    setUploading(true);
    try {
      await uploadMemePost(
        {
          uri: videoUri,
          fileName,
          mimeType,
          title: title.trim(),
          category,
        },
        token
      );
      setVideoUri(null);
      setTitle("");
      Alert.alert("Posted!", "Your meme clip is now live in the Community Feed.");
      onPublished();
    } catch (err) {
      Alert.alert(
        "Upload Failed",
        err instanceof Error ? err.message : "Could not upload meme."
      );
    } finally {
      setUploading(false);
    }
  };

  if (!user) {
    return (
      <View style={styles.authGate}>
        <Ionicons name="cloud-upload-outline" size={56} color={COLORS.accentLight} />
        <Text style={styles.gateTitle}>Post Memes to the Feed</Text>
        <Text style={styles.gateDesc}>
          Sign in with Google to upload MP4 meme clips, green screens, and hooks
          for other video editors to download.
        </Text>
        <TouchableOpacity style={styles.googleBtn} onPress={signInWithGoogle}>
          <Ionicons name="logo-google" size={20} color="#fff" />
          <Text style={styles.googleBtnText}>Sign in with Google</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
    >
      <Text style={styles.headerTitle}>Post a Meme Clip</Text>
      <Text style={styles.headerSub}>
        MP4 / MOV up to 20 MB • Uploads straight to Cloudflare R2
      </Text>

      <TouchableOpacity style={styles.pickerBox} onPress={pickVideo}>
        {videoUri ? (
          <Video
            source={{ uri: videoUri }}
            style={styles.previewVideo}
            resizeMode={ResizeMode.CONTAIN}
            shouldPlay
            isLooping
            useNativeControls
          />
        ) : (
          <View style={styles.pickerEmpty}>
            <Ionicons name="videocam-outline" size={44} color={COLORS.accentLight} />
            <Text style={styles.pickerText}>Tap to Pick Video from Gallery</Text>
            <Text style={styles.pickerHint}>Max 20 MB • Best under 30 seconds</Text>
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
        style={[styles.publishBtn, uploading && { opacity: 0.65 }]}
        disabled={uploading}
        onPress={handlePublish}
      >
        {uploading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Ionicons name="cloud-upload-outline" size={20} color="#fff" />
            <Text style={styles.publishBtnText}>Publish to Community Feed</Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bgPrimary },
  authGate: {
    flex: 1,
    backgroundColor: COLORS.bgPrimary,
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
    gap: 12,
  },
  gateTitle: { color: COLORS.textPrimary, fontSize: 22, fontWeight: "800" },
  gateDesc: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  googleBtn: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
  },
  googleBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  headerTitle: { color: COLORS.textPrimary, fontSize: 22, fontWeight: "800" },
  headerSub: { color: COLORS.textSecondary, fontSize: 12.5, marginTop: 4, marginBottom: 16 },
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
