import type { Image } from "@/use-cases/images";
import { ProfileUnavailable, type InstagramClient, type InstagramPost } from "@/use-cases/instagram";
import { postCode } from "@/use-cases/register-post";

const API_VERSION = "v24.0";
const POSTS_PER_QUERY = 50;
// User not found or without a Business/Creator account, in the Business Discovery response.
const PROFILE_NOT_FOUND = new Set([100, 110]);

type Media = {
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_url?: string;
  permalink: string;
  timestamp: string;
  children?: { data: { media_type: string; media_url?: string }[] };
};

/**
 * Business Discovery from the Instagram Graph API (ADR 0001), queried by Borali's Business account.
 * Without a token or ID it returns null and the Curator attaches the flyer.
 */
export function instagramMeta(
  token = process.env.INSTAGRAM_ACCESS_TOKEN,
  accountId = process.env.INSTAGRAM_BUSINESS_ID,
): InstagramClient | null {
  if (!token || !accountId) return null;
  return {
    async recentPosts(username) {
      const fields = `business_discovery.username(${username}){media.limit(${POSTS_PER_QUERY}){caption,media_type,media_url,permalink,timestamp,children{media_type,media_url}}}`;
      const url = `https://graph.facebook.com/${API_VERSION}/${accountId}?${new URLSearchParams({ fields, access_token: token })}`;
      const response = await fetch(url);
      const body = (await response.json()) as {
        business_discovery?: { media?: { data: Media[] } };
        error?: { message: string; code: number };
      };
      if (body.error) {
        if (PROFILE_NOT_FOUND.has(body.error.code)) {
          throw new ProfileUnavailable(`@${username} não foi encontrado como perfil Business ou Creator.`);
        }
        throw new Error(`Instagram responded ${response.status}: ${body.error.message}`);
      }
      return (body.business_discovery?.media?.data ?? []).flatMap((media): InstagramPost[] => {
        const code = postCode(media.permalink);
        if (!code) return [];
        return [{ code, caption: media.caption ?? "", imageUrl: imageOf(media), publishedAt: media.timestamp }];
      });
    },
    async downloadImage(url): Promise<Image> {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not download the post image (${response.status}).`);
      return {
        bytes: new Uint8Array(await response.arrayBuffer()),
        type: response.headers.get("content-type")?.split(";")[0] ?? "",
      };
    },
  };
}

/** Videos are left out; for a carousel, the first image counts. */
function imageOf(media: Media): string | null {
  if (media.media_type === "IMAGE") return media.media_url ?? null;
  if (media.media_type === "CAROUSEL_ALBUM") {
    return media.children?.data.find((child) => child.media_type === "IMAGE")?.media_url ?? null;
  }
  return null;
}
