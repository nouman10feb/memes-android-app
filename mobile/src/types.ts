export interface LibraryMeme {
  title: string;
  url: string;
  category: string;
  slug: string;
}

export interface CommunityPost {
  id: string;
  userId: string;
  title: string;
  category: string;
  videoUrl: string;
  likesCount: number;
  downloadsCount: number;
  createdAt: string;
  authorName: string;
  authorAvatar: string;
  likedByMe: boolean;
}

export interface SfxItem {
  key: string;
  name: string;
  folder: string;
  size: number;
  url: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url: string;
}
