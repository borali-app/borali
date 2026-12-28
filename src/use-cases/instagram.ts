import type { Image } from "./images";

/** Post as returned by Business Discovery. No images when it is a video or Meta omits the media. */
export type InstagramPost = { code: string; caption: string; imageUrls: string[]; publishedAt: string };

export interface InstagramClient {
  recentPosts(username: string): Promise<InstagramPost[]>;
  downloadImage(url: string): Promise<Image>;
}

/** The profile cannot be queried: it does not exist, is not Business/Creator or is restricted. */
export class ProfileUnavailable extends Error {}

const CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const INSTAGRAM_EPOCH = BigInt(1_314_220_021_721);

/**
 * When the post came out, read from its code: Instagram's ids start with the time. It works for pasted links, whose
 * date the API does not give. null for a code of another kind.
 */
export function postedAt(code: string): Date | null {
  if (!/^[\w-]{10,12}$/.test(code)) return null;
  const id = [...code].reduce((sum, character) => sum * BigInt(64) + BigInt(CODE_ALPHABET.indexOf(character)), BigInt(0));
  const date = new Date(Number((id >> BigInt(23)) + INSTAGRAM_EPOCH));
  return date.getUTCFullYear() < 2100 ? date : null;
}

export function normalizeProfile(text: string): string | null {
  const profile = text.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9._]+$/.test(profile) ? profile : null;
}
