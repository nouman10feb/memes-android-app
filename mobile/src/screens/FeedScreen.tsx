import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "../config";
import VideoClipPlayer from "../components/VideoClipPlayer";
import {
  deleteLocalPost,
  getLocalPosts,
  toggleLocalPostLike,
  type LocalPost,
} from "../services/localStore";
import { downloadVideoToGallery, shareMediaFile } from "../services/downloader";

export default function FeedScreen({
  onGoToPost,
}: {
  onGoToPost: () => void;
}) {
  const [posts, setPosts] = useState<LocalPost[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const loadPosts = useCallback(async () => {
    const list = await getLocalPosts();
    setPosts(list);
  }, []);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const handleLike = async (id: string) => {
    const updated = await toggleLocalPostLike(id);
    setPosts(updated);
  };

  const handleDelete = (post: LocalPost) => {
    Alert.alert("Delete Meme", `Remove "${post.title}" from your local feed?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const updated = await deleteLocalPost(post.id);
          setPosts(updated);
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>My Local Feed</Text>
          <Text style={styles.headerSub}>100% offline on-device meme feed</Text>
        </View>
        <TouchableOpacity style={styles.postBtn} onPress={onGoToPost}>
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.postBtnText}>Add Meme</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="videocam-outline" size={44} color={COLORS.accentLight} />
            <Text style={styles.emptyTitle}>Your Offline Feed is Empty</Text>
            <Text style={styles.emptyDesc}>
              Add meme videos from your phone gallery to organize, play, and
              export them offline anytime.
            </Text>
            <TouchableOpacity style={styles.retryBtn} onPress={onGoToPost}>
              <Text style={styles.retryBtnText}>Add First Meme</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => {
          const isPlaying = playingId === item.id;
          return (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.authorRow}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {(item.authorName || "C")[0].toUpperCase()}
                    </Text>
                  </View>
                  <View>
                    <Text style={styles.authorName}>{item.authorName}</Text>
                    <Text style={styles.categoryBadge}>{item.category}</Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => handleDelete(item)}>
                  <Ionicons
                    name="trash-outline"
                    size={20}
                    color={COLORS.textSecondary}
                  />
                </TouchableOpacity>
              </View>

              <Text style={styles.postTitle}>{item.title}</Text>

              <TouchableOpacity
                activeOpacity={0.95}
                style={styles.videoBox}
                onPress={() => setPlayingId(isPlaying ? null : item.id)}
              >
                {isPlaying ? (
                  <VideoClipPlayer
                    uri={item.localUri}
                    style={styles.video}
                    shouldPlay
                    loop
                    nativeControls
                  />
                ) : (
                  <View style={styles.playOverlay}>
                    <Ionicons name="play-circle" size={56} color="#fff" />
                  </View>
                )}
              </TouchableOpacity>

              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => handleLike(item.id)}
                >
                  <Ionicons
                    name={item.likedByMe ? "heart" : "heart-outline"}
                    size={20}
                    color={item.likedByMe ? COLORS.danger : COLORS.textSecondary}
                  />
                  <Text style={styles.actionText}>{item.likesCount}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() =>
                    shareMediaFile(item.localUri, item.title, "mp4", "video", item.id)
                  }
                >
                  <Ionicons
                    name="share-social-outline"
                    size={20}
                    color={COLORS.textSecondary}
                  />
                  <Text style={styles.actionText}>Share</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.downloadBtn}
                  onPress={() =>
                    downloadVideoToGallery(item.localUri, item.title, item.id)
                  }
                >
                  <Ionicons name="download-outline" size={18} color="#fff" />
                  <Text style={styles.downloadBtnText}>Save Gallery</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bgPrimary },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { color: COLORS.textPrimary, fontSize: 20, fontWeight: "800" },
  headerSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  postBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  postBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 14,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.accent,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  authorName: { color: COLORS.textPrimary, fontWeight: "700", fontSize: 14 },
  categoryBadge: { color: COLORS.accentLight, fontSize: 11, fontWeight: "600" },
  postTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 10,
  },
  videoBox: {
    width: "100%",
    height: 220,
    backgroundColor: "#000",
    borderRadius: 12,
    overflow: "hidden",
    position: "relative",
  },
  video: { width: "100%", height: "100%" },
  playOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
  },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 6, padding: 6 },
  actionText: { color: COLORS.textSecondary, fontWeight: "600", fontSize: 13 },
  downloadBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.success,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  downloadBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  emptyBox: {
    alignItems: "center",
    padding: 32,
    gap: 10,
  },
  emptyTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: "800" },
  emptyDesc: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  retryBtn: {
    marginTop: 8,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryBtnText: { color: "#fff", fontWeight: "700" },
});
