import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Audio } from "expo-av";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "../config";
import type { SfxItem } from "../types";
import { fetchSfxLibrary } from "../services/api";
import { shareMediaFile } from "../services/downloader";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SfxScreen() {
  const [folders, setFolders] = useState<string[]>(["All"]);
  const [selectedFolder, setSelectedFolder] = useState("All");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<SfxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  const loadSfx = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSfxLibrary({
        folder: selectedFolder === "All" ? undefined : selectedFolder,
        q: search.trim() || undefined,
      });
      setItems(data.items);
      if (selectedFolder === "All" && data.folders.length > 0) {
        setFolders(["All", ...data.folders]);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Connect your Memes Android R2 SFX bucket in worker/wrangler.jsonc."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedFolder, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadSfx();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadSfx]);

  useEffect(() => {
    return () => {
      soundRef.current?.unloadAsync().catch(() => {});
    };
  }, []);

  const handleTogglePlay = async (item: SfxItem) => {
    try {
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }
      if (playingKey === item.key) {
        setPlayingKey(null);
        return;
      }
      setPlayingKey(item.key);
      const { sound } = await Audio.Sound.createAsync(
        { uri: item.url },
        { shouldPlay: true }
      );
      soundRef.current = sound;
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          setPlayingKey(null);
        }
      });
    } catch {
      setPlayingKey(null);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Text style={styles.title}>SFX Library (R2)</Text>
        <Text style={styles.sub}>{items.length} sounds</Text>
      </View>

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

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.accent} />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Ionicons name="musical-notes-outline" size={42} color={COLORS.accentLight} />
          <Text style={styles.errorTitle}>SFX Bucket Not Connected Yet</Text>
          <Text style={styles.errorDesc}>{error}</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.key}
          contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }}
          renderItem={({ item }) => {
            const isPlaying = playingKey === item.key;
            const ext = item.key.split(".").pop() || "mp3";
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
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.exportBtn}
                  onPress={() => shareMediaFile(item.url, item.name, ext)}
                >
                  <Ionicons name="download-outline" size={16} color="#fff" />
                  <Text style={styles.exportText}>Use</Text>
                </TouchableOpacity>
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
    padding: 28,
    gap: 8,
  },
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
  errorTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "800" },
  errorDesc: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
});
