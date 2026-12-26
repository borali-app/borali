"use server";

import { notFound, redirect } from "next/navigation";
import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { PermissionDenied } from "@/use-cases/create-event";
import { editEvent, EventNotFound, setEventPublished } from "@/use-cases/curated-events";
import { removeUnusedImages } from "@/use-cases/past-events";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";
import { userSupabase } from "@/lib/session";
import type { EventFormState } from "./novo/actions";
import { readChanges } from "./read-event";

export async function saveEvent(id: number, _: EventFormState, form: FormData): Promise<EventFormState> {
  const parsed = readChanges(form);
  if ("error" in parsed) return parsed;

  const imageStore = supabaseImageStore(serverSupabase());
  let saved: Awaited<ReturnType<typeof editEvent>>;
  try {
    saved = await editEvent({
      supabase: await userSupabase(),
      imageStore,
      id,
      changes: parsed.input,
    });
  } catch (error) {
    if (error instanceof EventNotFound || error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível salvar o Evento." };
  }
  try {
    await removeUnusedImages({ supabase: serverSupabase(), imageStore, urls: saved.replacedImages });
  } catch (error) {
    // The Event is already saved; at worst, an unused file stays in the storage.
    console.error(error);
  }
  redirect(saved.isPublished ? `/${saved.city}/eventos/${id}` : `/curadoria/eventos/${id}?salvo=1`);
}

export async function changePublication(id: number, published: boolean): Promise<void> {
  try {
    await setEventPublished({ supabase: await userSupabase(), clock: systemClock, id, published });
  } catch (error) {
    if (error instanceof EventNotFound) notFound();
    throw error;
  }
  redirect(`/curadoria/eventos/${id}`);
}
