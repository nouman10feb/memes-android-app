import { Directory, File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Alert } from "react-native";
import {
  ACCOUNT_DAILY_DOWNLOAD_LIMIT,
  consumeDownloadQuota,
  getDownloadQuota,
  GUEST_DAILY_DOWNLOAD_LIMIT,
  recordOfflineDownload,
} from "./localStore";

function sanitizeFilename(name: string, ext: string): string {
  const clean = name
    .replace(/&#34;|&#39;|&amp;/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return `${clean || "meme_clip"}.${ext}`;
}

function getOfflineDir(): Directory {
  const dir = new Directory(Paths.document, "memes_offline");
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

async function ensureDownloadQuota(
  onRequireAccount?: () => void
): Promise<boolean> {
  const quota = await getDownloadQuota();
  if (quota.remaining > 0) return true;

  if (!quota.hasAccount) {
    Alert.alert(
      `Daily Limit Reached (${GUEST_DAILY_DOWNLOAD_LIMIT}/${GUEST_DAILY_DOWNLOAD_LIMIT})`,
      `Create a free account to unlock 3x more downloads (${ACCOUNT_DAILY_DOWNLOAD_LIMIT} downloads/day)!`,
      [
        { text: "Later", style: "cancel" },
        ...(onRequireAccount
          ? [
              {
                text: "Unlock 3x Quota",
                onPress: onRequireAccount,
              },
            ]
          : []),
      ]
    );
  } else {
    Alert.alert(
      `Daily Limit Reached (${ACCOUNT_DAILY_DOWNLOAD_LIMIT}/${ACCOUNT_DAILY_DOWNLOAD_LIMIT})`,
      "You have used all 30 downloads for today. Your quota resets automatically tomorrow."
    );
  }
  return false;
}

export async function downloadVideoToGallery(
  url: string,
  title: string,
  id?: string,
  onRequireAccount?: () => void
): Promise<string | null> {
  try {
    const fileName = sanitizeFilename(title, "mp4");
    const destination = new File(getOfflineDir(), fileName);

    let localUri = destination.uri;
    const isAlreadyLocal = url.startsWith("file://") || destination.exists;

    if (url.startsWith("file://")) {
      localUri = url;
    } else if (!destination.exists) {
      const allowed = await ensureDownloadQuota(onRequireAccount);
      if (!allowed) return null;

      const downloaded = await File.downloadFileAsync(url, destination, {
        idempotent: true,
      });
      localUri = downloaded.uri;
      await consumeDownloadQuota();
    }

    await recordOfflineDownload({
      id: id || fileName,
      title,
      type: "video",
      localUri,
      sourceUrl: url,
      savedAt: new Date().toISOString(),
    });

    const permission = await MediaLibrary.requestPermissionsAsync(true);
    if (permission.granted) {
      await MediaLibrary.saveToLibraryAsync(localUri);
      Alert.alert(
        "Saved Offline & Gallery",
        isAlreadyLocal
          ? `"${title}" saved to your gallery (0 quota used — already cached).`
          : `"${title}" is saved in your gallery and available offline.`
      );
    } else {
      Alert.alert(
        "Saved Offline",
        `"${title}" is saved inside the app for offline use.`
      );
    }

    return localUri;
  } catch (err) {
    Alert.alert(
      "Download Failed",
      err instanceof Error ? err.message : "Could not save this video."
    );
    return null;
  }
}

export async function shareMediaFile(
  url: string,
  title: string,
  ext = "mp4",
  type: "video" | "sfx" = "video",
  id?: string,
  onRequireAccount?: () => void
): Promise<string | null> {
  try {
    const fileName = sanitizeFilename(title, ext);
    const destination = new File(getOfflineDir(), fileName);

    let localUri = destination.uri;
    if (url.startsWith("file://")) {
      localUri = url;
    } else if (!destination.exists) {
      const allowed = await ensureDownloadQuota(onRequireAccount);
      if (!allowed) return null;

      const downloaded = await File.downloadFileAsync(url, destination, {
        idempotent: true,
      });
      localUri = downloaded.uri;
      await consumeDownloadQuota();
    }

    await recordOfflineDownload({
      id: id || fileName,
      title,
      type,
      localUri,
      sourceUrl: url,
      savedAt: new Date().toISOString(),
    });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(localUri, {
        dialogTitle: `Share / Export "${title}"`,
      });
    } else {
      Alert.alert("Saved Offline", `Saved to ${localUri}`);
    }
    return localUri;
  } catch (err) {
    Alert.alert(
      "Export Failed",
      err instanceof Error ? err.message : "Could not share this file."
    );
    return null;
  }
}
