import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "../config";
import type { LibraryMeme } from "../types";
import localMemesData from "../data/memes-data.json";
import {
  getDownloadQuota,
  getOfflineDownloads,
  type DownloadQuotaStatus,
} from "../services/localStore";
import { downloadVideoToGallery, shareMediaFile } from "../services/downloader";
import VideoClipPlayer from "../components/VideoClipPlayer";

const PAGE_SIZE = 24;
const ALL_MEMES = localMemesData as LibraryMeme[];

function cleanTitle(raw: string): string {
  return raw
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

export default function LibraryScreen({
  onOpenAccount,
}: {
  onOpenAccount: () => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<LibraryMeme | null>(null);
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);
  const [offlineMap, setOfflineMap] = useState<Record<string, string>>({});
  const [quota, setQuota] = useState<DownloadQuotaStatus | null>(null);
  const [copied, setCopied] = useState(false);

  const refreshState = async () => {
    const [downloads, q] = await Promise.all([
      getOfflineDownloads(),
      getDownloadQuota(),
    ]);
    const map: Record<string, string> = {};
    for (const d of downloads) {
      if (d.type === "video") {
        map[d.id] = d.localUri;
      }
    }
    setOfflineMap(map);
    setQuota(q);
  };

  useEffect(() => {
    refreshState();
  }, []);

  const categories = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of ALL_MEMES) {
      counts[m.category] = (counts[m.category] || 0) + 1;
    }
    const sorted = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    return ["All", ...sorted];
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_MEMES.filter((m) => {
      if (category !== "All" && m.category !== category) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const visible = filtered.slice(0, visibleCount);

  const handleSave = async (meme: LibraryMeme) => {
    setDownloadingUrl(meme.url);
    const savedUri = await downloadVideoToGallery(
      offlineMap[meme.slug] || meme.url,
      cleanTitle(meme.title),
      meme.slug,
      onOpenAccount
    );
    if (savedUri) {
      setOfflineMap((prev) => ({ ...prev, [meme.slug]: savedUri }));
    }
    setQuota(await getDownloadQuota());
    setDownloadingUrl(null);
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Text style={styles.title}>Clips &amp; Hooks Library</Text>
        <Text style={styles.countText}>
          {filtered.length.toLocaleString()} clips
        </Text>
      </View>

      {quota && (
        <View style={styles.quotaBar}>
          <Text style={styles.quotaText}>
            Downloads today: {quota.used}/{quota.limit}
            {quota.hasAccount ? " (3x Active)" : ""}
          </Text>
          {!quota.hasAccount && (
            <TouchableOpacity
              style={styles.unlockPill}
              onPress={onOpenAccount}
            >
              <Text style={styles.unlockPillText}>Get 3x (30/day)</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={COLORS.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search memes, green screen, IG hooks..."
          placeholderTextColor={COLORS.textMuted}
          value={search}
          onChangeText={(t) => {
            setSearch(t);
            setVisibleCount(PAGE_SIZE);
          }}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch("")}>
            <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={{ paddingHorizontal: 14, gap: 8 }}
      >
        {categories.map((cat) => {
          const active = cat === category;
          return (
            <TouchableOpacity
              key={cat}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                setCategory(cat);
                setVisibleCount(PAGE_SIZE);
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FlatList
        data={visible}
        keyExtractor={(item) => item.slug}
        numColumns={2}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }}
        renderItem={({ item }) => {
          const title = cleanTitle(item.title);
          const isSaving = downloadingUrl === item.url;
          const isSavedOffline = Boolean(offlineMap[item.slug]);
          return (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.85}
              onPress={() => {
                setCopied(false);
                setSelected(item);
              }}
            >
              <View style={styles.thumb}>
                <Ionicons name="play-circle" size={40} color={COLORS.accentLight} />
                <Text style={styles.catTag}>{item.category}</Text>
                {isSavedOffline && (
                  <View style={styles.offlineBadge}>
                    <Ionicons name="checkmark-circle" size={14} color="#4ade80" />
                  </View>
                )}
              </View>
              <Text style={styles.cardTitle} numberOfLines={2}>
                {title}
              </Text>
              <TouchableOpacity
                style={[
                  styles.cardSaveBtn,
                  isSavedOffline && { backgroundColor: COLORS.success },
                ]}
                disabled={isSaving}
                onPress={() => handleSave(item)}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons
                      name={isSavedOffline ? "checkmark-done" : "download-outline"}
                      size={14}
                      color="#fff"
                    />
                    <Text style={styles.cardSaveText}>
                      {isSavedOffline ? "Saved Offline" : "Save MP4"}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </TouchableOpacity>
          );
        }}
        ListFooterComponent={
          visibleCount < filtered.length ? (
            <TouchableOpacity
              style={styles.loadMoreBtn}
              onPress={() => setVisibleCount((v) => v + PAGE_SIZE)}
            >
              <Text style={styles.loadMoreText}>
                Load More ({(filtered.length - visibleCount).toLocaleString()} left)
              </Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        {selected && (
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle} numberOfLines={2}>
                  {cleanTitle(selected.title)}
                </Text>
                <TouchableOpacity onPress={() => setSelected(null)}>
                  <Ionicons name="close" size={24} color={COLORS.textPrimary} />
                </TouchableOpacity>
              </View>

              <View style={styles.modalVideoWrap}>
                <VideoClipPlayer
                  uri={offlineMap[selected.slug] || selected.url}
                  style={{ width: "100%", height: "100%" }}
                  shouldPlay
                  loop
                  nativeControls
                />
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.modalBtn, { backgroundColor: COLORS.success }]}
                  onPress={() => handleSave(selected)}
                >
                  <Ionicons name="download-outline" size={18} color="#fff" />
                  <Text style={styles.modalBtnText}>Save Offline</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalBtn, { backgroundColor: COLORS.accent }]}
                  onPress={async () => {
                    await shareMediaFile(
                      offlineMap[selected.slug] || selected.url,
                      cleanTitle(selected.title),
                      "mp4",
                      "video",
                      selected.slug,
                      onOpenAccount
                    );
                    setQuota(await getDownloadQuota());
                  }}
                >
                  <Ionicons name="share-outline" size={18} color="#fff" />
                  <Text style={styles.modalBtnText}>CapCut / Share</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.copyLinkBtn}
                onPress={async () => {
                  await Clipboard.setStringAsync(
                    `https://www.memes-download.com/meme/${selected.slug}`
                  );
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                <Text style={styles.copyLinkText}>
                  {copied ? "Copied Link!" : "Copy Meme Link"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bgPrimary },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  title: { color: COLORS.textPrimary, fontSize: 20, fontWeight: "800" },
  countText: { color: COLORS.accentLight, fontSize: 12, fontWeight: "700" },
  quotaBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quotaText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: "600" },
  unlockPill: {
    backgroundColor: COLORS.success,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  unlockPillText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 10,
    paddingHorizontal: 12,
    height: 44,
    backgroundColor: COLORS.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  searchInput: { flex: 1, color: COLORS.textPrimary, fontSize: 14 },
  chipScroll: { maxHeight: 42, marginBottom: 4 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: "#fff" },
  card: {
    flex: 1,
    backgroundColor: COLORS.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    justifyContent: "space-between",
  },
  thumb: {
    height: 100,
    borderRadius: 10,
    backgroundColor: COLORS.bgSecondary,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  catTag: {
    position: "absolute",
    top: 6,
    left: 6,
    backgroundColor: "rgba(124,58,237,0.85)",
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  offlineBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 10,
    padding: 2,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: "700",
    marginBottom: 8,
    minHeight: 34,
  },
  cardSaveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: COLORS.accent,
    paddingVertical: 7,
    borderRadius: 8,
  },
  cardSaveText: { color: "#fff", fontSize: 11.5, fontWeight: "700" },
  loadMoreBtn: {
    marginTop: 12,
    alignSelf: "center",
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.accent,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 999,
  },
  loadMoreText: { color: COLORS.accentLight, fontWeight: "700", fontSize: 13 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.82)",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: COLORS.bgSecondary,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 12,
  },
  modalTitle: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  modalVideoWrap: {
    width: "100%",
    height: 240,
    backgroundColor: "#000",
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 14,
  },
  modalActions: { flexDirection: "row", gap: 10 },
  modalBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
  },
  modalBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  copyLinkBtn: {
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
  },
  copyLinkText: { color: COLORS.textSecondary, fontWeight: "600", fontSize: 13 },
});
