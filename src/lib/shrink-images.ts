import { UPLOAD_SIZE_LIMIT } from "@/use-cases/images";

/** Same width the server keeps; anything above it would only use up the request limit. */
const MAX_WIDTH = 1080;
const QUALITIES = [0.85, 0.7, 0.55, 0.4, 0.25];

/** Shrinks the images in the browser so that a whole carousel fits in one request. */
export async function shrinkImages(files: File[]): Promise<File[]> {
  const budget = UPLOAD_SIZE_LIMIT / Math.max(files.length, 1);
  const shrunk: File[] = [];
  // One at a time: twenty decoded photos at once are too much for a phone.
  for (const file of files) shrunk.push(await shrink(file, budget));
  return shrunk;
}

async function shrink(file: File, budget: number): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_WIDTH / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency, and the default background would be black.
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let blob: Blob | null = null;
  for (const quality of QUALITIES) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= budget) break;
  }
  if (!blob) throw new Error(`Could not encode ${file.name}`);
  return new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: blob.type });
}
