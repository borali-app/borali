import type { Image } from "./images";

/** Post as returned by Business Discovery. No image when it is a video or Meta omits the media. */
export type InstagramPost = { code: string; caption: string; imageUrl: string | null; publishedAt: string };

export interface InstagramClient {
  recentPosts(username: string): Promise<InstagramPost[]>;
  downloadImage(url: string): Promise<Image>;
}

/** The profile cannot be queried: it does not exist, is not Business/Creator or is restricted. */
export class ProfileUnavailable extends Error {}

export function normalizeProfile(text: string): string | null {
  const profile = text.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9._]+$/.test(profile) ? profile : null;
}
