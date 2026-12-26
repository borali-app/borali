import { ProfileUnavailable, type InstagramClient, type InstagramPost } from "@/use-cases/instagram";
import type { Image } from "@/use-cases/images";

/** Business profiles with agreed posts; a missing profile answers as one that is not Business. */
export function fakeInstagram(
  profiles: Record<string, InstagramPost[]>,
  images: Record<string, Image> = {},
): InstagramClient & { queries: string[] } {
  const queries: string[] = [];
  return {
    queries,
    async recentPosts(username) {
      queries.push(username);
      const posts = profiles[username];
      if (!posts) throw new ProfileUnavailable(`@${username} não é um perfil Business ou Creator.`);
      return posts;
    },
    async downloadImage(url) {
      return images[url] ?? { bytes: new TextEncoder().encode(url), type: "image/jpeg" };
    },
  };
}

export function instagramPost(fields: Partial<InstagramPost> = {}): InstagramPost {
  const code = fields.code ?? `C${crypto.randomUUID().slice(0, 10)}`;
  return {
    code,
    caption: "Forró sábado na Ribeira!",
    imageUrls: [`https://cdn.instagram.exemplo/${code}.jpg`],
    publishedAt: "2026-12-13T12:00:00Z",
    ...fields,
  };
}
