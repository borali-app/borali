"use server";

import { redirect } from "next/navigation";
import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { ExtractorUnavailable, geminiExtractor } from "@/adapters/gemini";
import { instagramMeta } from "@/adapters/instagram-meta";
import { PermissionDenied } from "@/use-cases/create-event";
import { InvalidExtraction, extractDrafts } from "@/use-cases/extract-drafts";
import { InvalidPost, registerPostByLink } from "@/use-cases/register-post";
import { RateLimited } from "@/use-cases/rate-limit";
import { systemClock } from "@/lib/clock";
import { limitMember } from "@/lib/rate-limit";
import { userSupabase } from "@/lib/session";
import { serverSupabase } from "@/lib/server-supabase";

export type PostFormState = { error?: string };

export async function pastePost(_: PostFormState, form: FormData): Promise<PostFormState> {
  const text = (field: string) => String(form.get(field) ?? "").trim();
  const city = text("city");
  const files = form.getAll("images").filter((file) => file instanceof File && file.size > 0) as File[];

  try {
    await limitMember("extraction");
  } catch (error) {
    if (error instanceof RateLimited || error instanceof PermissionDenied) return { error: error.message };
    throw error;
  }

  const supabase = await userSupabase();
  const imageStore = supabaseImageStore(serverSupabase());
  let postId: number;
  try {
    const post = await registerPostByLink({
      supabase,
      imageStore,
      instagram: instagramMeta() ?? undefined,
      input: {
        city,
        link: text("link"),
        profile: text("profile"),
        caption: text("caption"),
        images: await Promise.all(
          files.map(async (file) => ({ bytes: new Uint8Array(await file.arrayBuffer()), type: file.type })),
        ),
      },
    });
    if ("alreadyRegistered" in post) return { error: "Este post já foi registrado." };
    postId = post.id;
  } catch (error) {
    if (error instanceof InvalidPost || error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível registrar o post." };
  }
  redirect(`/curadoria/revisao?cidade=${city}&${await extract(postId)}`);
}

export async function extractAgain(city: string, postId: number): Promise<void> {
  try {
    await limitMember("extraction");
  } catch (error) {
    if (!(error instanceof RateLimited)) throw error;
    redirect(`/curadoria/revisao?cidade=${city}&limite=1`);
  }
  redirect(`/curadoria/revisao?cidade=${city}&${await extract(postId)}`);
}

async function extract(postId: number): Promise<string> {
  try {
    const { drafts } = await extractDrafts({
      supabase: await userSupabase(),
      imageStore: supabaseImageStore(serverSupabase()),
      extractor: geminiExtractor(),
      clock: systemClock,
      postId,
    });
    return `extraidos=${drafts}`;
  } catch (error) {
    if (!(error instanceof ExtractorUnavailable || error instanceof InvalidExtraction)) throw error;
    console.error(error);
    return "falhou=1";
  }
}
