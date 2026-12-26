import sharp from "sharp";
import type { Image } from "@/use-cases/images";

/** Flyer width recommended by Instagram; anything above it only uses up Storage quota and traffic. */
const MAX_WIDTH = 1080;

export async function shrinkFlyer(image: Image): Promise<Image> {
  const bytes = await sharp(image.bytes)
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  return { bytes: new Uint8Array(bytes), type: "image/webp" };
}
