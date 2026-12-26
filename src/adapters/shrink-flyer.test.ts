import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { shrinkFlyer } from "./shrink-flyer";

async function jpeg(width: number, height: number) {
  const bytes = await sharp({ create: { width, height, channels: 3, background: "#c33" } }).jpeg().toBuffer();
  return { bytes: new Uint8Array(bytes), type: "image/jpeg" };
}

describe("shrinkFlyer", () => {
  it("converts to WebP up to 1080 px wide, keeping the aspect ratio", async () => {
    const resized = await shrinkFlyer(await jpeg(2160, 2700));

    expect(resized.type).toBe("image/webp");
    expect(await sharp(resized.bytes).metadata()).toMatchObject({ format: "webp", width: 1080, height: 1350 });
  });

  it("does not enlarge a smaller image", async () => {
    const resized = await shrinkFlyer(await jpeg(640, 800));

    expect(await sharp(resized.bytes).metadata()).toMatchObject({ width: 640, height: 800 });
  });
});
