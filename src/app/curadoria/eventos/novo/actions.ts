"use server";

import { redirect } from "next/navigation";
import { googlePlaces } from "@/adapters/google-places";
import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { RateLimited } from "@/use-cases/rate-limit";
import { searchVenues, type VenueResults } from "@/use-cases/search-venues";
import { DuplicateProducer } from "@/use-cases/producers";
import { createEvent, PermissionDenied } from "@/use-cases/create-event";
import { serverSupabase } from "@/lib/server-supabase";
import { limitMember } from "@/lib/rate-limit";
import { userSupabase } from "@/lib/session";
import { readEvent } from "../read-event";

export async function findVenues(city: string, text: string): Promise<VenueResults> {
  try {
    await limitMember("venueSearch");
  } catch (error) {
    if (!(error instanceof RateLimited || error instanceof PermissionDenied)) throw error;
    return { saved: [], found: [], mapFailed: false, refused: error.message };
  }
  return searchVenues({ supabase: await userSupabase(), search: googlePlaces(), city, text });
}

export type EventFormState = { error?: string };

export async function publishEvent(_: EventFormState, form: FormData): Promise<EventFormState> {
  const parsed = readEvent(form);
  if ("error" in parsed) return parsed;

  let id: number;
  try {
    ({ id } = await createEvent({
      supabase: await userSupabase(),
      imageStore: supabaseImageStore(serverSupabase()),
      input: parsed.input,
    }));
  } catch (error) {
    if (error instanceof PermissionDenied || error instanceof DuplicateProducer) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível publicar o Evento." };
  }
  redirect(`/${parsed.input.city}/eventos/${id}`);
}
