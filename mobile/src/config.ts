/**
 * Central configuration for "Memes: Clips, Hooks & SFX"
 *
 * Replace API_BASE_URL with your deployed Cloudflare Worker URL
 * from the "Memes Android" account, and paste your Google OAuth Client IDs
 * from Google Cloud Console (project: memes-download).
 */
export const CONFIG = {
  // Cloudflare Worker API URL (from `cd worker && npx wrangler deploy`)
  API_BASE_URL:
    process.env.EXPO_PUBLIC_API_BASE_URL ||
    "https://memes-android-api.memes-android.workers.dev",

  // Existing 2,400+ meme library hosted on memes-download.com
  MEMES_DATA_URL: "https://www.memes-download.com/memes-data.json",

  // Google OAuth Client IDs (from Google Cloud Console -> Google Auth Platform -> Clients)
  GOOGLE_WEB_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    "468493469920-tcf94pmjr04he02mr5p8pt7i49lpedsl.apps.googleusercontent.com",
  GOOGLE_IOS_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
    "468493469920-tcf94pmjr04he02mr5p8pt7i49lpedsl.apps.googleusercontent.com",
  GOOGLE_ANDROID_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
    "468493469920-tcf94pmjr04he02mr5p8pt7i49lpedsl.apps.googleusercontent.com",

  PRIVACY_POLICY_URL: "https://www.memes-download.com/privacy-policy",
  WHATSAPP_COMMUNITY_URL: "https://chat.whatsapp.com/IlTHUEqLwuY0TQXOLc4aj1",
};

export const COLORS = {
  bgPrimary: "#0a0a0f",
  bgSecondary: "#12121a",
  bgCard: "#1a1a2e",
  border: "#2a2a3e",
  accent: "#7c3aed",
  accentLight: "#a78bfa",
  success: "#25d366",
  danger: "#ef4444",
  textPrimary: "#f1f1f7",
  textSecondary: "#9ca3af",
  textMuted: "#6b7280",
};

export const UPLOAD_CATEGORIES = [
  "Trending",
  "Viral",
  "Green Screen",
  "IG Hook",
  "Transitional Hook",
  "Funny",
  "Indian",
  "Laughing",
  "Reaction",
  "Comedy",
  "Troll",
  "Meme",
] as const;
