# Memes: Clips, Hooks & SFX — 100% Local & Offline-First Expo App

This project is designed to be **100% locally manageable on your own PC and phone** — no cloud backend, no Google OAuth login wall, and no ngrok tunnel required.

## Run Locally on Your PC (Same Wi-Fi as Your Phone)
```bash
git clone https://github.com/nouman10feb/memes-android-app.git
cd memes-android-app/mobile
npm install
npx expo start
```
Scan the QR code in your terminal with **Expo Go** (SDK 58) on iOS or Android.

## Managing Your Catalog Locally
- **Memes & Hooks (2,398+ clips):** Edit `mobile/src/data/memes-data.json`
- **SFX Library (14 folders, 499 sounds):** Edit `mobile/src/data/sfx-data.json`
- **User Posts & Saved Clips:** Stored 100% locally on the device (`AsyncStorage` + `expo-file-system` `Paths.document/memes_offline`).

## Tabs
1. **Clips** — Instant offline search & category browsing of all 2,398+ clips + 1-tap Save Offline & Gallery.
2. **SFX** — Instant offline browsing of 14 SFX folders + 1-tap audio preview & CapCut/Share export.
3. **Add** — Pick any MP4/MOV video from your phone and save it directly into your local feed (no login required).
4. **My Feed** — Play, like, share, save to gallery, or delete your locally posted memes.
5. **Saved** — Manage your local creator name, offline downloaded MP4/SFX files, and local cache.

*(The optional Cloudflare Worker in `worker/` is still kept in the repo if you ever want to re-enable cloud sync later, but the mobile app does not require it.)*
