import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, File, Paths } from "expo-file-system";

const POSTS_KEY = "offline_memes_posts_v1";
const DOWNLOADS_KEY = "offline_memes_downloads_v1";
const PROFILE_KEY = "offline_memes_profile_v1";
const QUOTA_KEY = "offline_memes_daily_quota_v1";

export const GUEST_DAILY_DOWNLOAD_LIMIT = 10;
export const ACCOUNT_DAILY_DOWNLOAD_LIMIT = GUEST_DAILY_DOWNLOAD_LIMIT * 3; // 30 (3x)

export interface LocalProfile {
  name: string;
  email?: string;
  hasAccount?: boolean;
  createdAt?: string;
}

export interface DownloadQuotaStatus {
  date: string;
  used: number;
  limit: number;
  remaining: number;
  hasAccount: boolean;
}

export interface LocalPost {
  id: string;
  title: string;
  category: string;
  localUri: string;
  authorName: string;
  likesCount: number;
  likedByMe: boolean;
  createdAt: string;
}

export interface OfflineDownload {
  id: string;
  title: string;
  type: "video" | "sfx";
  localUri: string;
  sourceUrl: string;
  savedAt: string;
}

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMediaDir(): Directory {
  const dir = new Directory(Paths.document, "memes_offline");
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export async function getLocalProfile(): Promise<LocalProfile> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_KEY);
    if (raw) return JSON.parse(raw) as LocalProfile;
  } catch {
    // ignore
  }
  return { name: "Creator", hasAccount: false };
}

export async function saveLocalProfile(profile: LocalProfile): Promise<void> {
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export async function createLocalAccount(
  name: string,
  email: string
): Promise<LocalProfile> {
  const profile: LocalProfile = {
    name: name.trim() || "Creator",
    email: email.trim().toLowerCase(),
    hasAccount: true,
    createdAt: new Date().toISOString(),
  };
  await saveLocalProfile(profile);
  return profile;
}

export async function signOutLocalAccount(): Promise<LocalProfile> {
  const existing = await getLocalProfile();
  const guest: LocalProfile = {
    name: existing.name || "Creator",
    hasAccount: false,
  };
  await saveLocalProfile(guest);
  return guest;
}

export async function getDownloadQuota(): Promise<DownloadQuotaStatus> {
  const today = getTodayKey();
  const profile = await getLocalProfile();
  const hasAccount = Boolean(profile.hasAccount);
  const limit = hasAccount
    ? ACCOUNT_DAILY_DOWNLOAD_LIMIT
    : GUEST_DAILY_DOWNLOAD_LIMIT;

  let used = 0;
  try {
    const raw = await AsyncStorage.getItem(QUOTA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { date?: string; count?: number };
      if (parsed.date === today && typeof parsed.count === "number") {
        used = parsed.count;
      }
    }
  } catch {
    // ignore
  }

  return {
    date: today,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    hasAccount,
  };
}

export async function consumeDownloadQuota(): Promise<DownloadQuotaStatus> {
  const current = await getDownloadQuota();
  const nextUsed = current.used + 1;
  await AsyncStorage.setItem(
    QUOTA_KEY,
    JSON.stringify({ date: current.date, count: nextUsed })
  );
  return {
    ...current,
    used: nextUsed,
    remaining: Math.max(0, current.limit - nextUsed),
  };
}

export async function getLocalPosts(): Promise<LocalPost[]> {
  try {
    const raw = await AsyncStorage.getItem(POSTS_KEY);
    if (raw) return JSON.parse(raw) as LocalPost[];
  } catch {
    // ignore
  }
  return [];
}

export async function addLocalPost(params: {
  sourceUri: string;
  title: string;
  category: string;
  authorName: string;
}): Promise<LocalPost> {
  const id = `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const dir = getMediaDir();
  const dest = new File(dir, `${id}.mp4`);

  // Copy picked video into persistent app storage so it works offline forever
  const src = new File(params.sourceUri);
  src.copy(dest);

  const post: LocalPost = {
    id,
    title: params.title,
    category: params.category,
    localUri: dest.uri,
    authorName: params.authorName || "Creator",
    likesCount: 0,
    likedByMe: false,
    createdAt: new Date().toISOString(),
  };

  const existing = await getLocalPosts();
  await AsyncStorage.setItem(POSTS_KEY, JSON.stringify([post, ...existing]));
  return post;
}

export async function toggleLocalPostLike(id: string): Promise<LocalPost[]> {
  const existing = await getLocalPosts();
  const updated = existing.map((p) =>
    p.id === id
      ? {
          ...p,
          likedByMe: !p.likedByMe,
          likesCount: p.likedByMe
            ? Math.max(0, p.likesCount - 1)
            : p.likesCount + 1,
        }
      : p
  );
  await AsyncStorage.setItem(POSTS_KEY, JSON.stringify(updated));
  return updated;
}

export async function deleteLocalPost(id: string): Promise<LocalPost[]> {
  const existing = await getLocalPosts();
  const target = existing.find((p) => p.id === id);
  if (target) {
    try {
      const f = new File(target.localUri);
      if (f.exists) f.delete();
    } catch {
      // ignore
    }
  }
  const updated = existing.filter((p) => p.id !== id);
  await AsyncStorage.setItem(POSTS_KEY, JSON.stringify(updated));
  return updated;
}

export async function getOfflineDownloads(): Promise<OfflineDownload[]> {
  try {
    const raw = await AsyncStorage.getItem(DOWNLOADS_KEY);
    if (raw) return JSON.parse(raw) as OfflineDownload[];
  } catch {
    // ignore
  }
  return [];
}

export async function recordOfflineDownload(
  item: OfflineDownload
): Promise<void> {
  const existing = await getOfflineDownloads();
  const filtered = existing.filter((d) => d.id !== item.id);
  await AsyncStorage.setItem(
    DOWNLOADS_KEY,
    JSON.stringify([item, ...filtered])
  );
}

export async function removeOfflineDownload(
  id: string
): Promise<OfflineDownload[]> {
  const existing = await getOfflineDownloads();
  const target = existing.find((d) => d.id === id);
  if (target) {
    try {
      const f = new File(target.localUri);
      if (f.exists) f.delete();
    } catch {
      // ignore
    }
  }
  const updated = existing.filter((d) => d.id !== id);
  await AsyncStorage.setItem(DOWNLOADS_KEY, JSON.stringify(updated));
  return updated;
}

export async function clearAllLocalData(): Promise<void> {
  const dir = new Directory(Paths.document, "memes_offline");
  try {
    if (dir.exists) dir.delete();
  } catch {
    // ignore
  }
  await Promise.all([
    AsyncStorage.removeItem(POSTS_KEY),
    AsyncStorage.removeItem(DOWNLOADS_KEY),
    AsyncStorage.removeItem(QUOTA_KEY),
  ]);
}
