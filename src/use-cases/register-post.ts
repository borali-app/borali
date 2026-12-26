import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { PermissionDenied } from "./create-event";
import { FLYER_SIZE_LIMIT, type ImageStore, type Image } from "./images";
import { normalizeProfile, ProfileUnavailable, type InstagramClient } from "./instagram";

export class InvalidPost extends Error {}

/** Without an image, the flyer and the caption come from Instagram, if the profile is Business/Creator. */
export type PostInput = { city: string; link: string; profile: string; caption?: string; image?: Image };
export type RegisteredPost = { id: number } | { alreadyRegistered: true };

const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const RLS_DENIED = "42501";
const ALREADY_EXISTS = "23505";

/** The post code in the link is the same one the automatic collection finds in the permalink. */
export function postCode(link: string): string | null {
  return /^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reels?)\/([\w-]+)/i.exec(link.trim())?.[1] ?? null;
}

export async function registerPostByLink({
  supabase,
  imageStore,
  instagram,
  input,
}: {
  supabase: SupabaseClient;
  imageStore: ImageStore;
  instagram?: InstagramClient;
  input: PostInput;
}): Promise<RegisteredPost> {
  const code = postCode(input.link);
  if (!code) throw new InvalidPost("Cole o link de um post do Instagram (instagram.com/p/…).");
  const profile = normalizeProfile(input.profile);
  if (!profile) throw new InvalidPost("Informe o @ do perfil que publicou o post.");
  if (input.image) validateFlyer(input.image);
  if (!input.image && !instagram) throw new InvalidPost("Anexe o flyer do post.");

  const { data: city, error: cityError } = await supabase
    .from("city")
    .select("id")
    .eq("slug", input.city)
    .maybeSingle();
  if (cityError) throw cityError;
  if (!city) throw new InvalidPost("Cidade não encontrada.");

  const { data: existing, error: existingError } = await supabase
    .from("collected_post")
    .select("id")
    .eq("instagram_id", code)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing) return { alreadyRegistered: true };

  const { image, caption } = input.image
    ? { image: input.image, caption: input.caption ?? "" }
    : await fetchFromInstagram(instagram!, profile, code);
  const path = await imageStore.storePostImage(`${code}-${randomUUID()}.${validateFlyer(image)}`, image);
  const { data: post, error } = await supabase
    .from("collected_post")
    .insert({
      city_id: city.id,
      instagram_id: code,
      profile,
      link: `https://www.instagram.com/p/${code}/`,
      caption: caption.trim(),
      image: path,
    })
    .select("id")
    .single();
  if (error) {
    await imageStore.deletePostImage(path);
    // A Post from another City does not show up in the query above, but the unique key stops the duplicate.
    if (error.code === ALREADY_EXISTS) return { alreadyRegistered: true };
    throw error.code === RLS_DENIED ? new PermissionDenied() : error;
  }
  return { id: post.id };
}

function validateFlyer(image: Image): string {
  const extension = extensions[image.type];
  if (!extension) throw new InvalidPost("O flyer precisa ser JPG, PNG ou WebP.");
  if (image.bytes.byteLength > FLYER_SIZE_LIMIT) throw new InvalidPost("O flyer pode ter até 4 MB.");
  return extension;
}

async function fetchFromInstagram(
  instagram: InstagramClient,
  profile: string,
  code: string,
): Promise<{ image: Image; caption: string }> {
  let recentPosts;
  try {
    recentPosts = await instagram.recentPosts(profile);
  } catch (error) {
    if (!(error instanceof ProfileUnavailable)) throw error;
    throw new InvalidPost(`${error.message} Anexe o flyer e cole a legenda.`);
  }
  const post = recentPosts.find((recentPost) => recentPost.code === code);
  if (!post?.imageUrl) {
    throw new InvalidPost(`Não achei a imagem desse post entre os recentes de @${profile}. Anexe o flyer e cole a legenda.`);
  }
  return { image: await instagram.downloadImage(post.imageUrl), caption: post.caption };
}
