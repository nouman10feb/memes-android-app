import { CONFIG } from "../config";
import type { AuthUser, CommunityPost, LibraryMeme, SfxItem } from "../types";

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${CONFIG.API_BASE_URL}${path}`, {
    ...options,
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchLibraryMemes(): Promise<LibraryMeme[]> {
  const res = await fetch(CONFIG.MEMES_DATA_URL);
  if (!res.ok) throw new Error("Failed to load meme library");
  return (await res.json()) as LibraryMeme[];
}

export async function signInWithGoogleTokens(params: {
  idToken?: string;
  accessToken?: string;
}): Promise<{ token: string; user: AuthUser }> {
  return apiRequest("/api/auth/google", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
}

export async function fetchCommunityFeed(
  params: { category?: string; limit?: number; offset?: number } = {},
  token?: string | null
): Promise<CommunityPost[]> {
  const qs = new URLSearchParams();
  if (params.category && params.category !== "All") {
    qs.set("category", params.category);
  }
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.offset) qs.set("offset", String(params.offset));
  const query = qs.toString() ? `?${qs.toString()}` : "";
  const data = await apiRequest<{ posts: CommunityPost[] }>(
    `/api/feed${query}`,
    { method: "GET" },
    token
  );
  return data.posts;
}

export async function uploadMemePost(
  params: {
    uri: string;
    fileName: string;
    mimeType: string;
    title: string;
    category: string;
  },
  token: string
): Promise<CommunityPost> {
  const form = new FormData();
  form.append("title", params.title);
  form.append("category", params.category);
  form.append("file", {
    uri: params.uri,
    name: params.fileName,
    type: params.mimeType,
  } as unknown as Blob);

  const data = await apiRequest<{ post: CommunityPost }>(
    "/api/posts",
    { method: "POST", body: form },
    token
  );
  return data.post;
}

export async function toggleLikePost(
  postId: string,
  token: string
): Promise<{ liked: boolean }> {
  return apiRequest(`/api/posts/${postId}/like`, { method: "POST" }, token);
}

export async function trackPostDownload(postId: string): Promise<void> {
  await apiRequest(`/api/posts/${postId}/download`, { method: "POST" }).catch(
    () => {}
  );
}

export async function reportPost(
  postId: string,
  reason: string,
  token: string
): Promise<void> {
  await apiRequest(
    `/api/posts/${postId}/report`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    },
    token
  );
}

export async function blockUser(userId: string, token: string): Promise<void> {
  await apiRequest(`/api/users/${userId}/block`, { method: "POST" }, token);
}

export async function fetchSfxLibrary(params: {
  folder?: string;
  q?: string;
  cursor?: string;
} = {}): Promise<{
  folders: string[];
  items: SfxItem[];
  nextCursor: string | null;
}> {
  const qs = new URLSearchParams();
  if (params.folder && params.folder !== "All") qs.set("folder", params.folder);
  if (params.q) qs.set("q", params.q);
  if (params.cursor) qs.set("cursor", params.cursor);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest(`/api/sfx${query}`, { method: "GET" });
}

export async function fetchMyProfile(token: string): Promise<{
  user: AuthUser;
  posts: {
    id: string;
    title: string;
    category: string;
    video_url: string;
    likes_count: number;
    downloads_count: number;
    status: string;
    created_at: string;
  }[];
}> {
  return apiRequest("/api/me", { method: "GET" }, token);
}

export async function deleteMyAccount(token: string): Promise<void> {
  await apiRequest("/api/account", { method: "DELETE" }, token);
}
