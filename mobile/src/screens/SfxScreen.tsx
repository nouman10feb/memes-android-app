import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "../config";
import type { SfxItem } from "../types";
import localSfxData from "../data/sfx-data.json";
import {
  getDownloadQuota,
  getOfflineDownloads,
  type DownloadQuotaStatus,
} from "../services/localStore";
import { shareMediaFile } from "../services/downloader";

const SFX_DATA = localSfxData as { folders: string[]; items: SfxItem[] };

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SfxScreen({
  onOpenAccount,
}: {
  onOpenAccount: () => void;
}) {
  const [selectedFolder, setSelectedFolder] = useState("All");
  const [search, setSearch] = useState("");
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [offlineMap, setOfflineMap] = useState<Record<string, string>>({});
  const [quota, setQuota] = useState<DownloadQuotaStatus | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);

  const folders = useMemo(() => ["All", ...SFX_DATA.folders], []);

  useEffect(() => {
    Promise.all([getOfflineDownloads(), getDownloadQuota()]).then(
      ([list, q]) => {
        const map: Record<string, string> = {};
        for (const d of list) {
          if (d.type === "sfx") map[d.id] = d.localUri;
        }
        setOfflineMap(map);
        setQuota(q);
      }
    );
    return () => {
      playerRef.current?.remove();
    };
  }, []);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SFX_DATA.items.filter((item) => {
      if (selectedFolder !== "All" && item.folder !== selectedFolder) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.folder.toLowerCase().includes(q)
      );
    });
  }, [selectedFolder, search]);

  const handleTogglePlay = (item: SfxItem) => {
    try {
      if (playerRef.current) {
        playerRef.current.pause();
        playerRef.current.remove();
        playerRef.current = null;
      }
      if (playingKey === item.key) {
        setPlayingKey(null);
        return;
      }
      setPlayingKey(item.key);
      const uri = offlineMap[item.key] || item.url;
      const player = createAudioPlayer({ uri });
      playerRef.current = player;
      player.addListener("playbackStatusUpdate", (status) => {
        if (status.didJustFinish) {
          setPlayingKey(null);
        }
      });
      player.play();
    } catch {
      setPlayingKey(null);
    }
  };

  const handleUseSfx = async (item: SfxItem) => {
    const ext = item.key.split(".").pop() || "mp3";
    const saved = await shareMediaFile(
      offlineMap[item.key] || item.url,
      item.name,
      ext,
      "sfx",
      item.key,
      onOpenAccount
    );
    if (saved) {
      setOfflineMap((prev) => ({ ...prev, [item.key]: saved }));
    }
    setQuota(await getDownloadQuota());
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Text style={styles.title}>SFX Library</Text>
        <Text style={styles.sub}>{filteredItems.length} sounds</Text>
      </View>

      {quota && (
        <View style={styles.quotaBar}>
          <Text style={styles.quotaText}>
            Downloads today: {quota.used}/{quota.limit}
            {quota.hasAccount ? " (3x Active)" : ""}
          </Text>
          {!quota.hasAccount && (
            <TouchableOpacity style={styles.unlockPill} onPress={onOpenAccount}>
              <Text style={styles.unlockPillText}>Get 3x (30/day)</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={COLORS.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search whoosh, impact, riser, glitch..."
          placeholderTextColor={COLORS.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={{ paddingHorizontal: 14, gap: 8 }}
      >
        {folders.map((folder) => {
          const active = folder === selectedFolder;
          return (
            <TouchableOpacity
              key={folder}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setSelectedFolder(folder)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {folder}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.key}
        contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }}
        renderItem={({ item }) => {
          const isPlaying = playingKey === item.key;
          const isOffline = Boolean(offlineMap[item.key]);
          return (
            <View style={styles.row}>
              <TouchableOpacity
                style={[styles.playBtn, isPlaying && styles.playBtnActive]}
                onPress={() => handleTogglePlay(item)}
              >
                <Ionicons
                  name={isPlaying ? "stop" : "play"}
                  size={18}
                  color="#fff"
                />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={styles.sfxName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.sfxMeta}>
                  {item.folder} • {formatBytes(item.size)}
                  {isOffline ? " • Offline" : ""}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.exportBtn}
                onPress={() => handleUseSfx(item)}
              >
                <Ionicons name="download-outline" size={16} color="#fff" />
                <Text style={styles.exportText}>Use</Text>
              </TouchableOpacity>
            </View>
          );
        }}
      />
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
  sub: { color: COLORS.accentLight, fontSize: 12, fontWeight: "700" },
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
  chipScroll: { maxHeight: 42, marginBottom: 6 },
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
  },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    justifyContent: "center",
    alignItems: "center",
  },
  playBtnActive: { backgroundColor: COLORS.success },
  sfxName: { color: COLORS.textPrimary, fontWeight: "700", fontSize: 14 },
  sfxMeta: { color: COLORS.textSecondary, fontSize: 11.5, marginTop: 2 },
  exportBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.success,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  exportText: { color: "#fff", fontWeight: "700", fontSize: 12 },
});
