export interface Env {
  DB: D1Database;
  SFX_BUCKET: R2Bucket;
  USER_MEMES_BUCKET: R2Bucket;
  JWT_SECRET: string;
  GOOGLE_WEB_CLIENT_ID?: string;
  GOOGLE_ANDROID_CLIENT_ID?: string;
  SFX_PREFIX?: string;
  SFX_PUBLIC_BASE_URL?: string;
  USER_MEMES_PUBLIC_BASE_URL?: string;
  DEFAULT_POST_STATUS?: string;
}

interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url: string;
}

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);
const AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|aac|flac)$/i;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function signJwt(
  payload: Record<string, unknown>,
  secret: string
): Promise<string> {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30; // 30 days
  const body = base64UrlEncode(JSON.stringify({ ...payload, exp }));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${header}.${body}`)
  );
  return `${header}.${body}.${base64UrlEncode(new Uint8Array(sig))}`;
}

async function verifyJwt(
  token: string,
  secret: string
): Promise<Record<string, unknown> | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "HMAC",
    key,
    base64UrlDecode(sig),
    new TextEncoder().encode(`${header}.${body}`)
  );
  if (!ok) return null;
  const parsed = JSON.parse(new TextDecoder().decode(base64UrlDecode(body))) as Record<
    string,
    unknown
  >;
  if (typeof parsed.exp === "number" && parsed.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return parsed;
}

async function getAuthUser(request: Request, env: Env): Promise<AuthUser | null> {
  const auth = request.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token || !env.JWT_SECRET) return null;
  const payload = await verifyJwt(token, env.JWT_SECRET);
  if (!payload || typeof payload.sub !== "string") return null;

  const row = await env.DB.prepare(
    "SELECT id, email, name, avatar_url FROM users WHERE id = ?"
  )
    .bind(payload.sub)
    .first<AuthUser>();
  return row ?? null;
}

function buildPublicUrl(
  origin: string,
  prefixPath: string,
  r2Key: string,
  customBase?: string
): string {
  const encodedKey = r2Key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  if (customBase && customBase.trim()) {
    return `${customBase.replace(/\/+$/, "")}/${encodedKey}`;
  }
  return `${origin}/media/${prefixPath}/${encodedKey}`;
}

async function streamR2Object(
  request: Request,
  bucket: R2Bucket,
  key: string
): Promise<Response> {
  const rangeHeader = request.headers.get("Range");
  let object: R2ObjectBody | null = null;

  if (rangeHeader) {
    const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Number(match[2]) : undefined;
      object = await bucket.get(key, {
        range:
          end !== undefined
            ? { offset: start, length: end - start + 1 }
            : { offset: start },
      });
    }
  }

  if (!object) {
    object = await bucket.get(key);
  }
  if (!object) {
    return json({ error: "Media not found" }, 404);
  }

  const headers = new Headers(CORS_HEADERS);
  object.writeHttpMetadata(headers);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("ETag", object.httpEtag);

  if (!headers.get("Content-Type")) {
    if (key.endsWith(".mp4")) headers.set("Content-Type", "video/mp4");
    else if (key.endsWith(".mp3")) headers.set("Content-Type", "audio/mpeg");
    else if (key.endsWith(".wav")) headers.set("Content-Type", "audio/wav");
    else if (key.endsWith(".m4a")) headers.set("Content-Type", "audio/mp4");
    else if (key.endsWith(".ogg")) headers.set("Content-Type", "audio/ogg");
  }

  if (rangeHeader && object.range && "offset" in object.range) {
    const offset = object.range.offset ?? 0;
    const length = object.range.length ?? object.size - offset;
    const end = offset + length - 1;
    headers.set("Content-Range", `bytes ${offset}-${end}/${object.size}`);
    headers.set("Content-Length", String(length));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set("Content-Length", String(object.size));
  return new Response(object.body, { status: 200, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const { pathname } = url;

    try {
      // Health check
      if (pathname === "/health" && request.method === "GET") {
        return json({ ok: true, service: "memes-android-api" });
      }

      // Stream SFX or user-uploaded media from R2
      if (pathname.startsWith("/media/sfx/") && request.method === "GET") {
        const key = decodeURIComponent(pathname.slice("/media/sfx/".length));
        return streamR2Object(request, env.SFX_BUCKET, key);
      }
      if (pathname.startsWith("/media/uploads/") && request.method === "GET") {
        const key = decodeURIComponent(pathname.slice("/media/uploads/".length));
        return streamR2Object(request, env.USER_MEMES_BUCKET, key);
      }

      // Google OAuth Sign-In (accepts idToken or accessToken from Expo AuthSession)
      if (pathname === "/api/auth/google" && request.method === "POST") {
        const body = (await request.json()) as {
          idToken?: string;
          accessToken?: string;
        };
        type GoogleProfile = {
          sub?: string;
          email?: string;
          name?: string;
          picture?: string;
          aud?: string;
        };
        let profile: GoogleProfile | null = null;

        if (body.idToken) {
          const res = await fetch(
            `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.idToken)}`
          );
          if (!res.ok) return json({ error: "Invalid Google ID token" }, 401);
          profile = (await res.json()) as GoogleProfile;

          const allowedAudiences = [
            env.GOOGLE_WEB_CLIENT_ID,
            env.GOOGLE_ANDROID_CLIENT_ID,
          ].filter(Boolean);
          if (
            allowedAudiences.length > 0 &&
            profile?.aud &&
            !allowedAudiences.includes(profile.aud)
          ) {
            return json({ error: "Token audience mismatch" }, 401);
          }
        } else if (body.accessToken) {
          const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
            headers: { Authorization: `Bearer ${body.accessToken}` },
          });
          if (!res.ok) return json({ error: "Invalid Google access token" }, 401);
          profile = (await res.json()) as GoogleProfile;
        } else {
          return json({ error: "Missing idToken or accessToken" }, 400);
        }

        if (!profile?.sub || !profile.email) {
          return json({ error: "Incomplete Google profile" }, 400);
        }

        const existing = await env.DB.prepare(
          "SELECT id, email, name, avatar_url FROM users WHERE google_sub = ?"
        )
          .bind(profile.sub)
          .first<AuthUser>();

        let user: AuthUser;
        if (existing) {
          user = {
            ...existing,
            name: profile.name || existing.name,
            avatar_url: profile.picture || existing.avatar_url,
          };
          await env.DB.prepare(
            "UPDATE users SET name = ?, avatar_url = ? WHERE id = ?"
          )
            .bind(user.name, user.avatar_url, user.id)
            .run();
        } else {
          const id = crypto.randomUUID();
          user = {
            id,
            email: profile.email,
            name: profile.name || profile.email.split("@")[0],
            avatar_url: profile.picture || "",
          };
          await env.DB.prepare(
            "INSERT INTO users (id, google_sub, email, name, avatar_url) VALUES (?, ?, ?, ?, ?)"
          )
            .bind(user.id, profile.sub, user.email, user.name, user.avatar_url)
            .run();
        }

        const token = await signJwt({ sub: user.id, email: user.email }, env.JWT_SECRET);
        return json({ token, user });
      }

      // Current user profile
      if (pathname === "/api/me" && request.method === "GET") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401);
        const myPosts = await env.DB.prepare(
          `SELECT id, title, category, r2_key, likes_count, downloads_count, status, created_at
           FROM posts WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`
        )
          .bind(user.id)
          .all<{
            id: string;
            title: string;
            category: string;
            r2_key: string;
            likes_count: number;
            downloads_count: number;
            status: string;
            created_at: string;
          }>();

        return json({
          user,
          posts: (myPosts.results || []).map((p) => ({
            ...p,
            video_url: buildPublicUrl(
              url.origin,
              "uploads",
              p.r2_key,
              env.USER_MEMES_PUBLIC_BASE_URL
            ),
          })),
        });
      }

      // In-app Account Deletion (Google Play requirement)
      if (pathname === "/api/account" && request.method === "DELETE") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401);

        const userPosts = await env.DB.prepare(
          "SELECT r2_key FROM posts WHERE user_id = ?"
        )
          .bind(user.id)
          .all<{ r2_key: string }>();

        for (const p of userPosts.results || []) {
          await env.USER_MEMES_BUCKET.delete(p.r2_key).catch(() => {});
        }

        await env.DB.prepare("DELETE FROM post_likes WHERE user_id = ?")
          .bind(user.id)
          .run();
        await env.DB.prepare(
          "DELETE FROM blocked_users WHERE user_id = ? OR blocked_user_id = ?"
        )
          .bind(user.id, user.id)
          .run();
        await env.DB.prepare("DELETE FROM posts WHERE user_id = ?")
          .bind(user.id)
          .run();
        await env.DB.prepare("DELETE FROM users WHERE id = ?")
          .bind(user.id)
          .run();

        return json({ deleted: true });
      }

      // Community Feed (GET /api/feed)
      if (pathname === "/api/feed" && request.method === "GET") {
        const user = await getAuthUser(request, env);
        const limit = Math.min(Number(url.searchParams.get("limit") || 20), 50);
        const offset = Math.max(Number(url.searchParams.get("offset") || 0), 0);
        const category = url.searchParams.get("category")?.trim();

        const bindings: unknown[] = [];
        let where = "p.status = 'approved'";

        if (category && category !== "All") {
          where += " AND p.category = ?";
          bindings.push(category);
        }

        if (user) {
          where +=
            " AND p.user_id NOT IN (SELECT blocked_user_id FROM blocked_users WHERE user_id = ?)";
          bindings.push(user.id);
        }

        const sql = `
          SELECT
            p.id, p.user_id, p.title, p.category, p.r2_key,
            p.likes_count, p.downloads_count, p.created_at,
            u.name AS author_name, u.avatar_url AS author_avatar
            ${
              user
                ? ", EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = ?) AS liked_by_me"
                : ", 0 AS liked_by_me"
            }
          FROM posts p
          JOIN users u ON u.id = p.user_id
          WHERE ${where}
          ORDER BY p.created_at DESC
          LIMIT ? OFFSET ?
        `;

        const finalBindings = user
          ? [user.id, ...bindings, limit, offset]
          : [...bindings, limit, offset];

        const rows = await env.DB.prepare(sql)
          .bind(...finalBindings)
          .all<{
            id: string;
            user_id: string;
            title: string;
            category: string;
            r2_key: string;
            likes_count: number;
            downloads_count: number;
            created_at: string;
            author_name: string;
            author_avatar: string;
            liked_by_me: number;
          }>();

        return json({
          posts: (rows.results || []).map((r) => ({
            id: r.id,
            userId: r.user_id,
            title: r.title,
            category: r.category,
            videoUrl: buildPublicUrl(
              url.origin,
              "uploads",
              r.r2_key,
              env.USER_MEMES_PUBLIC_BASE_URL
            ),
            likesCount: r.likes_count,
            downloadsCount: r.downloads_count,
            createdAt: r.created_at,
            authorName: r.author_name,
            authorAvatar: r.author_avatar,
            likedByMe: Boolean(r.liked_by_me),
          })),
        });
      }

      // Upload a Community Meme (POST /api/posts)
      if (pathname === "/api/posts" && request.method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Please sign in with Google first" }, 401);

        const formData = await request.formData();
        const fileEntry = formData.get("file");
        const title = String(formData.get("title") || "").trim();
        const category = String(formData.get("category") || "Meme").trim();

        if (!title || title.length < 3 || title.length > 120) {
          return json({ error: "Title must be between 3 and 120 characters" }, 400);
        }
        if (!fileEntry || typeof fileEntry === "string") {
          return json({ error: "Missing video file" }, 400);
        }
        const file = fileEntry as File;
        if (file.size > MAX_UPLOAD_BYTES) {
          return json({ error: "Video must be 20 MB or smaller" }, 413);
        }

        const mimeType = file.type || "video/mp4";
        if (!ALLOWED_VIDEO_TYPES.has(mimeType)) {
          return json({ error: "Only MP4, MOV, or WebM videos are allowed" }, 400);
        }

        const ext = mimeType === "video/quicktime" ? "mov" : mimeType === "video/webm" ? "webm" : "mp4";
        const postId = crypto.randomUUID();
        const r2Key = `uploads/${user.id}/${postId}.${ext}`;

        await env.USER_MEMES_BUCKET.put(r2Key, file.stream(), {
          httpMetadata: {
            contentType: mimeType,
            cacheControl: "public, max-age=31536000, immutable",
          },
        });

        const status = env.DEFAULT_POST_STATUS === "pending" ? "pending" : "approved";
        await env.DB.prepare(
          `INSERT INTO posts (id, user_id, title, category, r2_key, mime_type, size_bytes, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(postId, user.id, title, category, r2Key, mimeType, file.size, status)
          .run();

        return json(
          {
            post: {
              id: postId,
              userId: user.id,
              title,
              category,
              status,
              videoUrl: buildPublicUrl(
                url.origin,
                "uploads",
                r2Key,
                env.USER_MEMES_PUBLIC_BASE_URL
              ),
              likesCount: 0,
              downloadsCount: 0,
              authorName: user.name,
              authorAvatar: user.avatar_url,
              likedByMe: false,
            },
          },
          201
        );
      }

      // Like / Unlike a post
      const likeMatch = /^\/api\/posts\/([^/]+)\/like$/.exec(pathname);
      if (likeMatch && request.method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401);
        const postId = likeMatch[1];

        const existing = await env.DB.prepare(
          "SELECT 1 FROM post_likes WHERE user_id = ? AND post_id = ?"
        )
          .bind(user.id, postId)
          .first();

        if (existing) {
          await env.DB.prepare(
            "DELETE FROM post_likes WHERE user_id = ? AND post_id = ?"
          )
            .bind(user.id, postId)
            .run();
          await env.DB.prepare(
            "UPDATE posts SET likes_count = MAX(likes_count - 1, 0) WHERE id = ?"
          )
            .bind(postId)
            .run();
          return json({ liked: false });
        } else {
          await env.DB.prepare(
            "INSERT INTO post_likes (user_id, post_id) VALUES (?, ?)"
          )
            .bind(user.id, postId)
            .run();
          await env.DB.prepare(
            "UPDATE posts SET likes_count = likes_count + 1 WHERE id = ?"
          )
            .bind(postId)
            .run();
          return json({ liked: true });
        }
      }

      // Track download count
      const dlMatch = /^\/api\/posts\/([^/]+)\/download$/.exec(pathname);
      if (dlMatch && request.method === "POST") {
        await env.DB.prepare(
          "UPDATE posts SET downloads_count = downloads_count + 1 WHERE id = ?"
        )
          .bind(dlMatch[1])
          .run();
        return json({ ok: true });
      }

      // Report post (Google Play UGC compliance — auto-hides at 3 unique reports)
      const reportMatch = /^\/api\/posts\/([^/]+)\/report$/.exec(pathname);
      if (reportMatch && request.method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401);
        const postId = reportMatch[1];
        const body = (await request.json().catch(() => ({}))) as { reason?: string };
        const reason = (body.reason || "Inappropriate content").slice(0, 200);

        await env.DB.prepare(
          "INSERT OR IGNORE INTO reports (id, post_id, reporter_user_id, reason) VALUES (?, ?, ?, ?)"
        )
          .bind(crypto.randomUUID(), postId, user.id, reason)
          .run();

        const countRow = await env.DB.prepare(
          "SELECT COUNT(*) AS cnt FROM reports WHERE post_id = ?"
        )
          .bind(postId)
          .first<{ cnt: number }>();

        if ((countRow?.cnt || 0) >= 3) {
          await env.DB.prepare("UPDATE posts SET status = 'hidden' WHERE id = ?")
            .bind(postId)
            .run();
        }
        return json({ reported: true });
      }

      // Block user (Google Play UGC compliance)
      const blockMatch = /^\/api\/users\/([^/]+)\/block$/.exec(pathname);
      if (blockMatch && request.method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401);
        const targetUserId = blockMatch[1];
        if (targetUserId === user.id) {
          return json({ error: "Cannot block yourself" }, 400);
        }
        await env.DB.prepare(
          "INSERT OR IGNORE INTO blocked_users (user_id, blocked_user_id) VALUES (?, ?)"
        )
          .bind(user.id, targetUserId)
          .run();
        return json({ blocked: true });
      }

      // List SFX Library directly from "Memes Android" R2 bucket (GET /api/sfx)
      if (pathname === "/api/sfx" && request.method === "GET") {
        const basePrefix = env.SFX_PREFIX || "";
        const folderFilter = url.searchParams.get("folder")?.trim() || "";
        const search = (url.searchParams.get("q") || "").trim().toLowerCase();
        const cursor = url.searchParams.get("cursor") || undefined;
        const limit = Math.min(Number(url.searchParams.get("limit") || 100), 500);

        const listPrefix = folderFilter
          ? `${basePrefix}${folderFilter.replace(/^\/+|\/+$/g, "")}/`
          : basePrefix;

        const [listed, folderList] = await Promise.all([
          env.SFX_BUCKET.list({
            prefix: listPrefix,
            cursor,
            limit,
          }),
          env.SFX_BUCKET.list({
            prefix: basePrefix,
            delimiter: "/",
            limit: 500,
          }),
        ]);

        const folders = new Set<string>();
        for (const p of folderList.delimitedPrefixes || []) {
          const clean = (basePrefix && p.startsWith(basePrefix) ? p.slice(basePrefix.length) : p)
            .replace(/^\/+|\/+$/g, "");
          if (clean) folders.add(clean);
        }
        const items: {
          key: string;
          name: string;
          folder: string;
          size: number;
          url: string;
        }[] = [];

        for (const obj of listed.objects) {
          if (!AUDIO_EXT_RE.test(obj.key)) continue;
          const rel = basePrefix && obj.key.startsWith(basePrefix)
            ? obj.key.slice(basePrefix.length)
            : obj.key;
          const parts = rel.split("/").filter(Boolean);
          const fileName = parts[parts.length - 1] || obj.key;
          const folder = parts.length > 1 ? parts[parts.length - 2] : "General";
          folders.add(folder);

          const displayName = fileName.replace(AUDIO_EXT_RE, "").replace(/[_-]+/g, " ");
          if (search && !displayName.toLowerCase().includes(search) && !folder.toLowerCase().includes(search)) {
            continue;
          }

          items.push({
            key: obj.key,
            name: displayName,
            folder,
            size: obj.size,
            url: buildPublicUrl(
              url.origin,
              "sfx",
              obj.key,
              env.SFX_PUBLIC_BASE_URL
            ),
          });
        }

        return json({
          folders: Array.from(folders).sort(),
          items,
          nextCursor: listed.truncated ? listed.cursor : null,
        });
      }

      return json({ error: "Not found" }, 404);
    } catch (err) {
      return json(
        { error: err instanceof Error ? err.message : "Internal server error" },
        500
      );
    }
  },
};
