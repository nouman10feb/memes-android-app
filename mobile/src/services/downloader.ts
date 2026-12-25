import { Directory, File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Alert } from "react-native";
import { recordOfflineDownload } from "./localStore";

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

export async function downloadVideoToGallery(
  url: string,
  title: string,
  id?: string
): Promise<string | null> {
  try {
    const fileName = sanitizeFilename(title, "mp4");
    const destination = new File(getOfflineDir(), fileName);

    let localUri = destination.uri;
    if (url.startsWith("file://")) {
      localUri = url;
    } else if (!destination.exists) {
      const downloaded = await File.downloadFileAsync(url, destination, {
        idempotent: true,
      });
      localUri = downloaded.uri;
    }

    await recordOfflineDownload({
      id: id || fileName,
      title,
      type: "video",
      localUri,
      sourceUrl: url,
      savedAt: new Date().toISOString(),
    });

    const permission = await MediaLibrary.requestPermissionsAsync();
    if (permission.granted) {
      const asset = await MediaLibrary.createAssetAsync(localUri);
      const album = await MediaLibrary.getAlbumAsync("Memes");
      if (album) {
        await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
      } else {
        await MediaLibrary.createAlbumAsync("Memes", asset, false);
      }
      Alert.alert(
        "Saved Offline & Gallery",
        `"${title}" is saved in your Memes gallery and available offline.`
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
  id?: string
): Promise<string | null> {
  try {
    const fileName = sanitizeFilename(title, ext);
    const destination = new File(getOfflineDir(), fileName);

    let localUri = destination.uri;
    if (url.startsWith("file://")) {
      localUri = url;
    } else if (!destination.exists) {
      const downloaded = await File.downloadFileAsync(url, destination, {
        idempotent: true,
      });
      localUri = downloaded.uri;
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
