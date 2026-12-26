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
  ALLOWED_ORIGINS?: string;
}

type UserRole = "user" | "moderator" | "admin";

interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url: string;
  role: UserRole;
}

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_JSON_BYTES = 16 * 1024; // 16 KB
const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);
const ALLOWED_CATEGORIES = new Set([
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
]);
const AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|aac|flac)$/i;

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
};

function getCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("Origin");
  const allowed = (env.ALLOWED_ORIGINS || "https://www.memes-download.com,https://memes-download.com")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  const headers: Record<string, string> = {
    ...SECURITY_HEADERS,
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    Vary: "Origin",
  };

  if (origin && allowed.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function json(
  data: unknown,
  status: number,
  request: Request,
  env: Env
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...getCorsHeaders(request, env),
    },
  });
}

function getClientIp(request: Request): string {
  return request.headers.get("CF-Connecting-IP") || "unknown";
}

async function writeAuditLog(
  env: Env,
  params: {
    actorUserId?: string | null;
    action: string;
    targetType?: string;
    targetId?: string;
    ip?: string;
    details?: string;
  }
): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, ip, details)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        crypto.randomUUID(),
        params.actorUserId || null,
        params.action,
        params.targetType || "",
        params.targetId || "",
        params.ip || "",
        (params.details || "").slice(0, 300)
      )
      .run();
  } catch {
    // Audit logging should never break primary responses
  }
}

async function checkRateLimit(
  env: Env,
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    "SELECT count, reset_at FROM rate_limits WHERE key = ?"
  )
    .bind(key)
    .first<{ count: number; reset_at: number }>();

  if (!row || row.reset_at <= now) {
    await env.DB.prepare(
      "INSERT OR REPLACE INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)"
    )
      .bind(key, now + windowSeconds)
      .run();
    return true;
  }

  if (row.count >= maxRequests) {
    return false;
  }

  await env.DB.prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?")
    .bind(key)
    .run();
  return true;
}

async function readJsonBody<T>(request: Request): Promise<T> {
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > MAX_JSON_BYTES) {
    throw new Error("Request body too large");
  }
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) {
    throw new Error("Request body too large");
  }
  return JSON.parse(text || "{}") as T;
}

function hasValidVideoMagicBytes(headerBytes: Uint8Array, mimeType: string): boolean {
  if (headerBytes.length < 12) return false;
  if (mimeType === "video/webm") {
    // EBML header: 1A 45 DF A3
    return (
      headerBytes[0] === 0x1a &&
      headerBytes[1] === 0x45 &&
      headerBytes[2] === 0xdf &&
      headerBytes[3] === 0xa3
    );
  }
  // MP4 / MOV ISO Base Media File Format: "ftyp" at byte offset 4
  return (
    headerBytes[4] === 0x66 &&
    headerBytes[5] === 0x74 &&
    headerBytes[6] === 0x79 &&
    headerBytes[7] === 0x70
  );
}

function isSafeR2Key(key: string): boolean {
  return key.length > 0 && !key.includes("..") && !key.startsWith("/");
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
  const padded =
    str.replace(/-/g, "+").replace(/_/g, "/") +
    "==".slice(0, (4 - (str.length % 4)) % 4);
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
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7; // 7 days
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
  const parsed = JSON.parse(
    new TextDecoder().decode(base64UrlDecode(body))
  ) as Record<string, unknown>;
  if (
    typeof parsed.exp === "number" &&
    parsed.exp < Math.floor(Date.now() / 1000)
  ) {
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
    "SELECT id, email, name, avatar_url, role FROM users WHERE id = ?"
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
  env: Env,
  bucket: R2Bucket,
  key: string
): Promise<Response> {
  if (!isSafeR2Key(key)) {
    return json({ error: "Invalid media path" }, 400, request, env);
  }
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
    return json({ error: "Media not found" }, 404, request, env);
  }

  const headers = new Headers(getCorsHeaders(request, env));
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
      return new Response(null, {
        status: 204,
        headers: getCorsHeaders(request, env),
      });
    }

    const url = new URL(request.url);
    const { pathname } = url;
    const ip = getClientIp(request);

    try {
      // Health check
      if (pathname === "/health" && request.method === "GET") {
        return json({ ok: true, service: "memes-android-api" }, 200, request, env);
      }

      // Stream SFX or user-uploaded media from R2
      if (pathname.startsWith("/media/sfx/") && request.method === "GET") {
        const key = decodeURIComponent(pathname.slice("/media/sfx/".length));
        return streamR2Object(request, env, env.SFX_BUCKET, key);
      }
      if (pathname.startsWith("/media/uploads/") && request.method === "GET") {
        const key = decodeURIComponent(pathname.slice("/media/uploads/".length));
        return streamR2Object(request, env, env.USER_MEMES_BUCKET, key);
      }

      // Google OAuth Sign-In (rate-limited: 10 attempts / 15 min per IP)
      if (pathname === "/api/auth/google" && request.method === "POST") {
        const allowed = await checkRateLimit(env, `auth:${ip}`, 10, 900);
        if (!allowed) {
          await writeAuditLog(env, {
            action: "rate_limited",
            targetType: "auth",
            ip,
            details: "Google login rate limit exceeded",
          });
          return json(
            { error: "Too many sign-in attempts. Try again later." },
            429,
            request,
            env
          );
        }

        const body = await readJsonBody<{
          idToken?: string;
          accessToken?: string;
        }>(request);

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
          if (!res.ok) {
            await writeAuditLog(env, {
              action: "auth_failed",
              targetType: "google_id_token",
              ip,
            });
            return json({ error: "Invalid Google ID token" }, 401, request, env);
          }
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
            await writeAuditLog(env, {
              action: "auth_failed",
              targetType: "google_audience_mismatch",
              ip,
            });
            return json({ error: "Token audience mismatch" }, 401, request, env);
          }
        } else if (body.accessToken) {
          const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
            headers: { Authorization: `Bearer ${body.accessToken}` },
          });
          if (!res.ok) {
            await writeAuditLog(env, {
              action: "auth_failed",
              targetType: "google_access_token",
              ip,
            });
            return json({ error: "Invalid Google access token" }, 401, request, env);
          }
          profile = (await res.json()) as GoogleProfile;
        } else {
          return json(
            { error: "Missing idToken or accessToken" },
            400,
            request,
            env
          );
        }

        if (!profile?.sub || !profile.email) {
          return json({ error: "Incomplete Google profile" }, 400, request, env);
        }

        const existing = await env.DB.prepare(
          "SELECT id, email, name, avatar_url, role FROM users WHERE google_sub = ?"
        )
          .bind(profile.sub)
          .first<AuthUser>();

        let user: AuthUser;
        if (existing) {
          user = {
            ...existing,
            name: (profile.name || existing.name).slice(0, 80),
            avatar_url: (profile.picture || existing.avatar_url).slice(0, 500),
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
            name: (profile.name || profile.email.split("@")[0]).slice(0, 80),
            avatar_url: (profile.picture || "").slice(0, 500),
            role: "user",
          };
          await env.DB.prepare(
            "INSERT INTO users (id, google_sub, email, name, avatar_url, role) VALUES (?, ?, ?, ?, ?, 'user')"
          )
            .bind(user.id, profile.sub, user.email, user.name, user.avatar_url)
            .run();
        }

        const token = await signJwt(
          { sub: user.id, role: user.role },
          env.JWT_SECRET
        );
        return json({ token, user }, 200, request, env);
      }

      // Current user profile (scoped strictly to authenticated user.id)
      if (pathname === "/api/me" && request.method === "GET") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401, request, env);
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

        return json(
          {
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
          },
          200,
          request,
          env
        );
      }

      // In-app Account Deletion (scoped strictly to authenticated user.id)
      if (pathname === "/api/account" && request.method === "DELETE") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401, request, env);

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

        await writeAuditLog(env, {
          actorUserId: user.id,
          action: "account_deleted",
          targetType: "user",
          targetId: user.id,
          ip,
        });

        return json({ deleted: true }, 200, request, env);
      }

      // Community Feed (GET /api/feed)
      if (pathname === "/api/feed" && request.method === "GET") {
        const user = await getAuthUser(request, env);
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 20), 1), 50);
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

        return json(
          {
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
          },
          200,
          request,
          env
        );
      }

      // Upload a Community Meme (quota: 10 uploads / 24h per user + magic byte check)
      if (pathname === "/api/posts" && request.method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) {
          return json(
            { error: "Please sign in with Google first" },
            401,
            request,
            env
          );
        }

        const allowed = await checkRateLimit(env, `upload:${user.id}`, 10, 86400);
        if (!allowed) {
          await writeAuditLog(env, {
            actorUserId: user.id,
            action: "rate_limited",
            targetType: "upload",
            ip,
            details: "Daily upload quota exceeded",
          });
          return json(
            { error: "Daily upload limit reached (10 videos/day)." },
            429,
            request,
            env
          );
        }

        const formData = await request.formData();
        const fileEntry = formData.get("file");
        const title = String(formData.get("title") || "").trim();
        const category = String(formData.get("category") || "Meme").trim();

        if (!title || title.length < 3 || title.length > 120) {
          return json(
            { error: "Title must be between 3 and 120 characters" },
            400,
            request,
            env
          );
        }
        if (!ALLOWED_CATEGORIES.has(category)) {
          return json({ error: "Invalid category" }, 400, request, env);
        }
        if (!fileEntry || typeof fileEntry === "string") {
          return json({ error: "Missing video file" }, 400, request, env);
        }
        const file = fileEntry as File;
        if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
          return json(
            { error: "Video must be between 1 byte and 20 MB" },
            413,
            request,
            env
          );
        }

        const mimeType = file.type || "video/mp4";
        if (!ALLOWED_VIDEO_TYPES.has(mimeType)) {
          return json(
            { error: "Only MP4, MOV, or WebM videos are allowed" },
            400,
            request,
            env
          );
        }

        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!hasValidVideoMagicBytes(bytes, mimeType)) {
          return json(
            { error: "Uploaded file content is not a valid MP4/MOV/WebM video" },
            400,
            request,
            env
          );
        }

        const ext =
          mimeType === "video/quicktime"
            ? "mov"
            : mimeType === "video/webm"
              ? "webm"
              : "mp4";
        const postId = crypto.randomUUID();
        const r2Key = `uploads/${user.id}/${postId}.${ext}`;

        await env.USER_MEMES_BUCKET.put(r2Key, bytes, {
          httpMetadata: {
            contentType: mimeType,
            cacheControl: "public, max-age=31536000, immutable",
          },
        });

        const status =
          env.DEFAULT_POST_STATUS === "pending" ? "pending" : "approved";
        await env.DB.prepare(
          `INSERT INTO posts (id, user_id, title, category, r2_key, mime_type, size_bytes, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            postId,
            user.id,
            title,
            category,
            r2Key,
            mimeType,
            file.size,
            status
          )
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
          201,
          request,
          env
        );
      }

      // Delete Post (IDOR protection: only owner, moderator, or admin)
      const deletePostMatch = /^\/api\/posts\/([^/]+)$/.exec(pathname);
      if (deletePostMatch && request.method === "DELETE") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401, request, env);
        const postId = deletePostMatch[1];

        const post = await env.DB.prepare(
          "SELECT id, user_id, r2_key FROM posts WHERE id = ?"
        )
          .bind(postId)
          .first<{ id: string; user_id: string; r2_key: string }>();

        if (!post) return json({ error: "Post not found" }, 404, request, env);

        const isPrivileged = user.role === "admin" || user.role === "moderator";
        if (post.user_id !== user.id && !isPrivileged) {
          await writeAuditLog(env, {
            actorUserId: user.id,
            action: "permission_denied",
            targetType: "post",
            targetId: postId,
            ip,
            details: "Attempted to delete another user's post",
          });
          return json({ error: "Forbidden" }, 403, request, env);
        }

        await env.USER_MEMES_BUCKET.delete(post.r2_key).catch(() => {});
        await env.DB.prepare("DELETE FROM posts WHERE id = ?").bind(postId).run();

        await writeAuditLog(env, {
          actorUserId: user.id,
          action: isPrivileged && post.user_id !== user.id ? "admin_delete_post" : "delete_post",
          targetType: "post",
          targetId: postId,
          ip,
        });

        return json({ deleted: true }, 200, request, env);
      }

      // Moderator / Admin post moderation (RBAC enforced + audit logged)
      const modMatch = /^\/api\/admin\/posts\/([^/]+)\/status$/.exec(pathname);
      if (modMatch && request.method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401, request, env);
        if (user.role !== "admin" && user.role !== "moderator") {
          await writeAuditLog(env, {
            actorUserId: user.id,
            action: "permission_denied",
            targetType: "admin_post_status",
            targetId: modMatch[1],
            ip,
          });
          return json({ error: "Forbidden" }, 403, request, env);
        }

        const body = await readJsonBody<{ status?: string }>(request);
        if (!body.status || !["approved", "pending", "hidden"].includes(body.status)) {
          return json({ error: "Invalid status" }, 400, request, env);
        }

        await env.DB.prepare("UPDATE posts SET status = ? WHERE id = ?")
          .bind(body.status, modMatch[1])
          .run();

        await writeAuditLog(env, {
          actorUserId: user.id,
          action: "admin_post_status_change",
          targetType: "post",
          targetId: modMatch[1],
          ip,
          details: `status=${body.status}`,
        });

        return json({ ok: true, status: body.status }, 200, request, env);
      }

      // Like / Unlike a post
      const likeMatch = /^\/api\/posts\/([^/]+)\/like$/.exec(pathname);
      if (likeMatch && request.method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401, request, env);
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
          return json({ liked: false }, 200, request, env);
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
          return json({ liked: true }, 200, request, env);
        }
      }

      // Track download count with daily quota (10/day guest, 30/day 3x with account)
      const dlMatch = /^\/api\/posts\/([^/]+)\/download$/.exec(pathname);
      if (dlMatch && request.method === "POST") {
        const user = await getAuthUser(request, env);
        const dailyLimit = user ? 30 : 10;
        const rateKey = user ? `dl:user:${user.id}` : `dl:ip:${ip}`;
        const allowed = await checkRateLimit(env, rateKey, dailyLimit, 86400);
        if (!allowed) {
          return json(
            {
              error: user
                ? "Daily download limit reached (30/day)."
                : "Daily guest download limit reached (10/day). Sign in to unlock 3x quota (30/day).",
              requiresAccount: !user,
              dailyLimit,
            },
            429,
            request,
            env
          );
        }
        await env.DB.prepare(
          "UPDATE posts SET downloads_count = downloads_count + 1 WHERE id = ?"
        )
          .bind(dlMatch[1])
          .run();
        return json({ ok: true, dailyLimit }, 200, request, env);
      }

      // Report post (rate-limited: 20/hr per user; auto-hides at 3 unique reports)
      const reportMatch = /^\/api\/posts\/([^/]+)\/report$/.exec(pathname);
      if (reportMatch && request.method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401, request, env);
        const allowed = await checkRateLimit(env, `report:${user.id}`, 20, 3600);
        if (!allowed) {
          return json({ error: "Report rate limit exceeded" }, 429, request, env);
        }

        const postId = reportMatch[1];
        const body = await readJsonBody<{ reason?: string }>(request).catch(
          () => ({} as { reason?: string })
        );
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
        return json({ reported: true }, 200, request, env);
      }

      // Block user
      const blockMatch = /^\/api\/users\/([^/]+)\/block$/.exec(pathname);
      if (blockMatch && request.method === "POST") {
        const user = await getAuthUser(request, env);
        if (!user) return json({ error: "Unauthorized" }, 401, request, env);
        const targetUserId = blockMatch[1];
        if (targetUserId === user.id) {
          return json({ error: "Cannot block yourself" }, 400, request, env);
        }
        await env.DB.prepare(
          "INSERT OR IGNORE INTO blocked_users (user_id, blocked_user_id) VALUES (?, ?)"
        )
          .bind(user.id, targetUserId)
          .run();
        return json({ blocked: true }, 200, request, env);
      }

      // List SFX Library from R2 bucket (GET /api/sfx)
      if (pathname === "/api/sfx" && request.method === "GET") {
        const basePrefix = env.SFX_PREFIX || "";
        const folderFilter = url.searchParams.get("folder")?.trim() || "";
        const search = (url.searchParams.get("q") || "").trim().toLowerCase();
        const cursor = url.searchParams.get("cursor") || undefined;
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100), 1), 500);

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
          const clean = (
            basePrefix && p.startsWith(basePrefix) ? p.slice(basePrefix.length) : p
          ).replace(/^\/+|\/+$/g, "");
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
          const rel =
            basePrefix && obj.key.startsWith(basePrefix)
              ? obj.key.slice(basePrefix.length)
              : obj.key;
          const parts = rel.split("/").filter(Boolean);
          const fileName = parts[parts.length - 1] || obj.key;
          const folder = parts.length > 1 ? parts[parts.length - 2] : "General";
          folders.add(folder);

          const displayName = fileName
            .replace(AUDIO_EXT_RE, "")
            .replace(/[_-]+/g, " ");
          if (
            search &&
            !displayName.toLowerCase().includes(search) &&
            !folder.toLowerCase().includes(search)
          ) {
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

        return json(
          {
            folders: Array.from(folders).sort(),
            items,
            nextCursor: listed.truncated ? listed.cursor : null,
          },
          200,
          request,
          env
        );
      }

      return json({ error: "Not found" }, 404, request, env);
    } catch (err) {
      await writeAuditLog(env, {
        action: "server_error",
        targetType: pathname,
        ip,
        details: err instanceof Error ? err.message : "Unhandled error",
      });
      return json({ error: "Internal server error" }, 500, request, env);
    }
  },
};
