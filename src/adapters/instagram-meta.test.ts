import { afterEach, expect, it, vi } from "vitest";
import { instagramMeta } from "./instagram-meta";

afterEach(() => vi.unstubAllGlobals());

it("returns every image of a carousel, without the videos", async () => {
  const post = { permalink: "https://www.instagram.com/p/Cabc/", timestamp: "2026-12-17T23:33:58+0000" };
  const media = [
    {
      ...post,
      media_type: "CAROUSEL_ALBUM",
      children: {
        data: [
          { media_type: "IMAGE", media_url: "https://cdn/1.jpg" },
          { media_type: "VIDEO", media_url: "https://cdn/2.mp4" },
          { media_type: "IMAGE", media_url: "https://cdn/3.jpg" },
        ],
      },
    },
    { ...post, media_type: "IMAGE", media_url: "https://cdn/4.jpg" },
    { ...post, media_type: "VIDEO", media_url: "https://cdn/5.mp4" },
  ];
  vi.stubGlobal("fetch", async () => Response.json({ business_discovery: { media: { data: media } } }));

  const posts = await instagramMeta("token", "id")!.recentPosts("agenda");

  expect(posts.map((recent) => recent.imageUrls)).toEqual([
    ["https://cdn/1.jpg", "https://cdn/3.jpg"],
    ["https://cdn/4.jpg"],
    [],
  ]);
});
