# Memes: Clips, Hooks & SFX (Expo Go + Cloudflare D1/R2)

## Project Structure
- `worker/` — Cloudflare Worker API using D1 (`memes-android-db`) + R2 (`SFX_BUCKET` & `USER_MEMES_BUCKET`) in your **Memes Android** Cloudflare account.
- `mobile/` — Expo Go Android app (React Native + TypeScript) with Community Feed, 2,400+ Clips & Hooks Library, R2 SFX Library, Meme Upload, Google Sign-In, and native Gallery downloads.

## 1. Deploy Cloudflare Worker + D1 (in "Memes Android" account)
```bash
cd worker
npm install
npx wrangler login
npx wrangler d1 create memes-android-db
```
Paste the `database_id` and your R2 bucket name(s) into `worker/wrangler.jsonc`, then run:
```bash
npm run db:migrate:remote
npx wrangler secret put JWT_SECRET
npx wrangler secret put GOOGLE_WEB_CLIENT_ID
npx wrangler secret put GOOGLE_ANDROID_CLIENT_ID
npm run deploy
```

## 2. Run Mobile App in Expo Go
Update `API_BASE_URL`, `GOOGLE_WEB_CLIENT_ID`, and `GOOGLE_ANDROID_CLIENT_ID` in `mobile/src/config.ts`, then:
```bash
cd mobile
npm install
npx expo start
```
Scan the QR code with **Expo Go** on Android.
