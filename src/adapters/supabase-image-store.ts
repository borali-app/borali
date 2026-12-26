import type { SupabaseClient } from "@supabase/supabase-js";
import type { ImageStore } from "@/use-cases/images";
import { shrinkFlyer } from "./shrink-flyer";

const POSTS = "posts";
const FLYERS = "flyers";

/** Supabase Storage with the secret key: callers have already passed the RLS of the Post/Draft. */
export function supabaseImageStore(supabase: SupabaseClient): ImageStore {
  const posts = () => supabase.storage.from(POSTS);
  return {
    async storePostImage(name, image) {
      const resized = await shrinkFlyer(image);
      const { data, error } = await posts().upload(name.replace(/\.\w+$/, ".webp"), resized.bytes, {
        contentType: resized.type,
      });
      if (error) throw error;
      return data.path;
    },
    async readPostImage(path) {
      const { data, error } = await posts().download(path);
      if (error) throw error;
      return { bytes: new Uint8Array(await data.arrayBuffer()), type: data.type };
    },
    async postImageUrl(path) {
      const { data, error } = await posts().createSignedUrl(path, 60 * 60);
      if (error) throw error;
      return data.signedUrl;
    },
    async deletePostImages(paths) {
      const { error } = await posts().remove(paths);
      if (error) throw error;
    },
    async publishFlyer(path) {
      const { error } = await posts().copy(path, path, { destinationBucket: FLYERS });
      if (error && !("statusCode" in error && error.statusCode === "409")) throw error;
      return supabase.storage.from(FLYERS).getPublicUrl(path).data.publicUrl;
    },
    async publishImage(name, image) {
      const resized = await shrinkFlyer(image);
      const flyers = supabase.storage.from(FLYERS);
      const { error } = await flyers.upload(name, resized.bytes, { contentType: resized.type });
      if (error) throw error;
      return flyers.getPublicUrl(name).data.publicUrl;
    },
    publishedImageName(url) {
      const folder = supabase.storage.from(FLYERS).getPublicUrl("").data.publicUrl.replace(/\/*$/, "/");
      const name = url.startsWith(folder) ? url.slice(folder.length) : "";
      return /^[\w-]+\.\w+$/.test(name) ? name : null;
    },
    async deletePublishedImage(name) {
      const { error } = await supabase.storage.from(FLYERS).remove([name]);
      if (error) throw error;
    },
  };
}
