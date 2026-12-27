"use server";

import { notFound, redirect } from "next/navigation";
import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { DuplicateProducer } from "@/use-cases/producers";
import { PermissionDenied } from "@/use-cases/create-event";
import { editEvent, setEventPublished } from "@/use-cases/curated-events";
import { EventNotFound } from "@/use-cases/event-not-found";
import { removeUnusedImages } from "@/use-cases/past-events";
import { changeRecurrence, frequencies, InvalidRecurrence, type RecurrenceChanges } from "@/use-cases/recurrence";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";
import { notifyChangesAfterResponse } from "@/lib/notify-changes";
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
    if (error instanceof EventNotFound || error instanceof PermissionDenied || error instanceof DuplicateProducer) {
      return { error: error.message };
    }
    console.error(error);
    return { error: "Não foi possível salvar o Evento." };
  }
  notifyChangesAfterResponse();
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

export type RecurrenceFormState = { error?: string };

export async function saveRecurrence(id: number, _: RecurrenceFormState, form: FormData): Promise<RecurrenceFormState> {
  const text = (field: string) => String(form.get(field) ?? "").trim();
  const frequency = frequencies.find((option) => option === text("frequency"));
  if (!frequency) return { error: "Escolha de quanto em quanto tempo o Evento se repete." };
  return applyRecurrence(id, {
    rule: { frequency, start: text("start"), end: text("end") || null, until: text("until") || null },
  });
}

export async function pauseRecurrence(id: number, paused: boolean): Promise<RecurrenceFormState> {
  return applyRecurrence(id, { paused });
}

export async function endRecurrence(id: number): Promise<RecurrenceFormState> {
  return applyRecurrence(id, { end: "today" });
}

async function applyRecurrence(id: number, changes: RecurrenceChanges): Promise<RecurrenceFormState> {
  try {
    await changeRecurrence({ supabase: await userSupabase(), clock: systemClock, id, changes });
  } catch (error) {
    if (error instanceof EventNotFound || error instanceof InvalidRecurrence) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível salvar a Recorrência." };
  }
  notifyChangesAfterResponse();
  redirect(`/curadoria/eventos/${id}?salvo=1`);
}
