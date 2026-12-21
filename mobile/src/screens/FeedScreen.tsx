import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "../config";
import type { CommunityPost } from "../types";
import { useAuth } from "../context/AuthContext";
import VideoClipPlayer from "../components/VideoClipPlayer";
import {
  blockUser,
  fetchCommunityFeed,
  reportPost,
  toggleLikePost,
  trackPostDownload,
} from "../services/api";
import { downloadVideoToGallery, shareMediaFile } from "../services/downloader";

export default function FeedScreen({
  onGoToPost,
}: {
  onGoToPost: () => void;
}) {
  const { token, user, signInWithGoogle } = useAuth();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const list = await fetchCommunityFeed({ limit: 30 }, token);
        setPosts(list);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Deploy the Worker API and update API_BASE_URL in src/config.ts."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token]
  );

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const handleLike = async (post: CommunityPost) => {
    if (!token) {
      Alert.alert("Sign In Required", "Sign in with Google to like posts.", [
        { text: "Cancel", style: "cancel" },
        { text: "Sign In", onPress: () => signInWithGoogle() },
      ]);
      return;
    }
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              likedByMe: !p.likedByMe,
              likesCount: p.likedByMe
                ? Math.max(0, p.likesCount - 1)
                : p.likesCount + 1,
            }
          : p
      )
    );
    try {
      await toggleLikePost(post.id, token);
    } catch {
      loadFeed();
    }
  };

  const handleDownload = async (post: CommunityPost) => {
    setDownloadingId(post.id);
    const saved = await downloadVideoToGallery(post.videoUrl, post.title);
    if (saved) {
      trackPostDownload(post.id);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id ? { ...p, downloadsCount: p.downloadsCount + 1 } : p
        )
      );
    }
    setDownloadingId(null);
  };

  const handleMoreActions = (post: CommunityPost) => {
    Alert.alert(post.title, "Choose an action", [
      {
        text: "Copy Video Link",
        onPress: async () => {
          await Clipboard.setStringAsync(post.videoUrl);
          Alert.alert("Copied", "Video link copied to clipboard.");
        },
      },
      {
        text: "Report Post",
        style: "destructive",
        onPress: async () => {
          if (!token) {
            Alert.alert("Sign In Required", "Sign in to report posts.");
            return;
          }
          await reportPost(post.id, "Inappropriate or copyright violation", token);
          Alert.alert(
            "Reported",
            "Thank you. Our moderation system has logged your report."
          );
        },
      },
      ...(user && user.id !== post.userId
        ? [
            {
              text: `Block ${post.authorName}`,
              style: "destructive" as const,
              onPress: async () => {
                if (!token) return;
                await blockUser(post.userId, token);
                setPosts((prev) => prev.filter((p) => p.userId !== post.userId));
                Alert.alert("User Blocked", "You will no longer see their posts.");
              },
            },
          ]
        : []),
      { text: "Cancel", style: "cancel" },
    ]);
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.muted}>Loading community feed...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Community Feed</Text>
          <Text style={styles.headerSub}>User-posted meme clips &amp; edits</Text>
        </View>
        <TouchableOpacity style={styles.postBtn} onPress={onGoToPost}>
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.postBtnText}>Post Meme</Text>
        </TouchableOpacity>
      </View>

      {error ? (
        <View style={styles.emptyBox}>
          <Ionicons name="cloud-offline-outline" size={42} color={COLORS.accentLight} />
          <Text style={styles.emptyTitle}>Connect Your Worker API</Text>
          <Text style={styles.emptyDesc}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => loadFeed()}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadFeed(true)}
              tintColor={COLORS.accent}
            />
          }
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="videocam-outline" size={44} color={COLORS.accentLight} />
              <Text style={styles.emptyTitle}>No community memes yet</Text>
              <Text style={styles.emptyDesc}>
                Be the first creator to post a meme clip to the feed!
              </Text>
              <TouchableOpacity style={styles.retryBtn} onPress={onGoToPost}>
                <Text style={styles.retryBtnText}>Post First Meme</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => {
            const isPlaying = playingId === item.id;
            const isDownloading = downloadingId === item.id;
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.authorRow}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>
                        {(item.authorName || "U")[0].toUpperCase()}
                      </Text>
                    </View>
                    <View>
                      <Text style={styles.authorName}>{item.authorName}</Text>
                      <Text style={styles.categoryBadge}>{item.category}</Text>
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => handleMoreActions(item)}>
                    <Ionicons
                      name="ellipsis-horizontal"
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
                      uri={item.videoUrl}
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
                    onPress={() => handleLike(item)}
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
                    onPress={() => shareMediaFile(item.videoUrl, item.title, "mp4")}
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
                    disabled={isDownloading}
                    onPress={() => handleDownload(item)}
                  >
                    {isDownloading ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <>
                        <Ionicons name="download-outline" size={18} color="#fff" />
                        <Text style={styles.downloadBtnText}>
                          Save ({item.downloadsCount})
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bgPrimary },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.bgPrimary,
    gap: 10,
  },
  muted: { color: COLORS.textSecondary, fontSize: 14 },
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
