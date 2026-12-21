import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Alert } from "react-native";

function sanitizeFilename(name: string, ext: string): string {
  const clean = name
    .replace(/&#34;|&#39;|&amp;/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return `${clean || "meme_clip"}.${ext}`;
}

export async function downloadVideoToGallery(
  url: string,
  title: string
): Promise<boolean> {
  try {
    const permission = await MediaLibrary.requestPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permission Needed",
        "Please allow media access so we can save MP4 memes directly to your phone gallery."
      );
      return false;
    }

    const fileName = sanitizeFilename(title, "mp4");
    const localUri = `${FileSystem.cacheDirectory}${fileName}`;
    const result = await FileSystem.downloadAsync(url, localUri);

    const asset = await MediaLibrary.createAssetAsync(result.uri);
    const album = await MediaLibrary.getAlbumAsync("Memes");
    if (album) {
      await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
    } else {
      await MediaLibrary.createAlbumAsync("Memes", asset, false);
    }

    Alert.alert("Saved to Gallery", `"${title}" saved to your Memes album.`);
    return true;
  } catch (err) {
    Alert.alert(
      "Download Failed",
      err instanceof Error ? err.message : "Could not save this video."
    );
    return false;
  }
}

export async function shareMediaFile(
  url: string,
  title: string,
  ext = "mp4"
): Promise<void> {
  try {
    const fileName = sanitizeFilename(title, ext);
    const localUri = `${FileSystem.cacheDirectory}${fileName}`;
    const result = await FileSystem.downloadAsync(url, localUri);

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(result.uri, {
        dialogTitle: `Share / Export "${title}"`,
      });
    } else {
      Alert.alert("Downloaded", `Saved to ${result.uri}`);
    }
  } catch (err) {
    Alert.alert(
      "Export Failed",
      err instanceof Error ? err.message : "Could not share this file."
    );
  }
}
