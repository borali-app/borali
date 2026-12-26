"use server";

import { redirect } from "next/navigation";
import { googlePlaces } from "@/adapters/google-places";
import { searchVenues } from "@/use-cases/search-venues";
import { createEvent, PermissionDenied } from "@/use-cases/create-event";
import { userSupabase } from "@/lib/session";
import { readEvent } from "../read-event";

export async function findVenues(city: string, text: string) {
  return searchVenues({ supabase: await userSupabase(), search: googlePlaces(), city, text });
}

export type EventFormState = { error?: string };

export async function publishEvent(_: EventFormState, form: FormData): Promise<EventFormState> {
  const parsed = readEvent(form);
  if ("error" in parsed) return parsed;

  let id: number;
  try {
    ({ id } = await createEvent({ supabase: await userSupabase(), input: parsed.input }));
  } catch (error) {
    if (error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível publicar o Evento." };
  }
  redirect(`/${parsed.input.city}/eventos/${id}`);
}
