export type Image = { bytes: Uint8Array; type: string };

/** Flyers of Posts (private until the Review) and of Events (public). */
export interface ImageStore {
  storePostImage(name: string, image: Image): Promise<string>;
  readPostImage(path: string): Promise<Image>;
  postImageUrl(path: string): Promise<string>;
  deletePostImages(paths: string[]): Promise<void>;
  publishFlyer(path: string): Promise<string>;
}

// Vercel rejects requests above 4.5 MB, so this is also the limit for all the images of a Post together.
export const UPLOAD_SIZE_LIMIT = 4 * 1024 * 1024;

/** The most images Instagram accepts in a carousel. */
export const POST_IMAGES_LIMIT = 20;
