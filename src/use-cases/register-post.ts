import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { PermissionDenied } from "./create-event";
import { POST_IMAGES_LIMIT, UPLOAD_SIZE_LIMIT, type ImageStore, type Image } from "./images";
import { normalizeProfile, postedAt, ProfileUnavailable, type InstagramClient } from "./instagram";

export class InvalidPost extends Error {}

/** Without images, they and the caption come from Instagram, if the profile is Business/Creator. */
export type PostInput = { city: string; link: string; profile: string; caption?: string; images?: Image[] };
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
  const attached = input.images?.length ? input.images : null;
  if (attached) validateImages(attached);
  if (!attached && !instagram) throw new InvalidPost("Anexe as imagens do post.");

  const { data: city, error: cityError } = await supabase
    .from("city")
    .select("id")
    .eq("slug", input.city)
    .maybeSingle();
  if (cityError) throw cityError;
  if (!city) throw new InvalidPost("Cidade não encontrada.");

  const { data: existing, error: existingError } = await supabase
    .from("collected_post")
    .select("id, status")
    .eq("instagram_id", code)
    .maybeSingle();
  if (existingError) throw existingError;
  // A discarded Post may have been missing images: pasting it again gives it another chance.
  if (existing && existing.status !== "discarded") return { alreadyRegistered: true };

  const { images, caption } = attached
    ? { images: attached, caption: input.caption ?? "" }
    : await fetchFromInstagram(instagram!, profile, code);
  const paths = await storeImages(imageStore, code, images);
  const content = {
    profile,
    link: `https://www.instagram.com/p/${code}/`,
    caption: caption.trim(),
    images: paths,
  };
  const posts = supabase.from("collected_post");
  const { data: post, error } = await (existing
    ? posts.update({ ...content, status: "pending" }).eq("id", existing.id).eq("status", "discarded")
    : posts.insert({ city_id: city.id, instagram_id: code, posted_at: postedAt(code)?.toISOString() ?? null, ...content })
  )
    .select("id")
    .maybeSingle();
  if (error || !post) {
    await imageStore.deletePostImages(paths);
    // A Post from another City does not show up in the query above, but the unique key stops the duplicate.
    // Without a row, someone else has just pasted the same discarded Post.
    if (!error || error.code === ALREADY_EXISTS) return { alreadyRegistered: true };
    throw error.code === RLS_DENIED ? new PermissionDenied() : error;
  }
  return { id: post.id };
}

async function storeImages(imageStore: ImageStore, code: string, images: Image[]): Promise<string[]> {
  validateImages(images);
  const results = await Promise.allSettled(
    images.map((image) => imageStore.storePostImage(`${code}-${randomUUID()}.${extensions[image.type]}`, image)),
  );
  const paths = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  const failure = results.find((result) => result.status === "rejected");
  if (failure) {
    if (paths.length > 0) await imageStore.deletePostImages(paths);
    throw failure.reason;
  }
  return paths;
}

function validateImages(images: Image[]) {
  if (images.length > POST_IMAGES_LIMIT) throw new InvalidPost(`Um post tem no máximo ${POST_IMAGES_LIMIT} imagens.`);
  for (const image of images) {
    if (!extensions[image.type]) throw new InvalidPost("As imagens precisam ser JPG, PNG ou WebP.");
    if (image.bytes.byteLength > UPLOAD_SIZE_LIMIT) throw new InvalidPost("Cada imagem pode ter até 4 MB.");
  }
}

async function fetchFromInstagram(
  instagram: InstagramClient,
  profile: string,
  code: string,
): Promise<{ images: Image[]; caption: string }> {
  let recentPosts;
  try {
    recentPosts = await instagram.recentPosts(profile);
  } catch (error) {
    if (!(error instanceof ProfileUnavailable)) throw error;
    throw new InvalidPost(`${error.message} Anexe as imagens e cole a legenda.`);
  }
  const post = recentPosts.find((recentPost) => recentPost.code === code);
  if (!post?.imageUrls.length) {
    throw new InvalidPost(`Não achei as imagens desse post entre os recentes de @${profile}. Anexe as imagens e cole a legenda.`);
  }
  return {
    images: await Promise.all(post.imageUrls.map((url) => instagram.downloadImage(url))),
    caption: post.caption,
  };
}
