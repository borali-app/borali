"use server";

import { redirect } from "next/navigation";
import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { DuplicateProducer } from "@/use-cases/producers";
import { PermissionDenied } from "@/use-cases/create-event";
import {
  approveAsUpdate,
  approveAsDuplicate,
  approveDraft,
  DraftNotFound,
  MissingReason,
  rejectDraft,
  rejectDrafts,
} from "@/use-cases/review";
import { getCuratedEvent } from "@/use-cases/get-event";
import { notifyChangesAfterResponse } from "@/lib/notify-changes";
import { userSupabase } from "@/lib/session";
import { serverSupabase } from "@/lib/server-supabase";
import type { EventFormState } from "../eventos/novo/actions";
import { readEvent, readChanges } from "../eventos/read-event";

export async function approve(id: number, _: EventFormState, form: FormData): Promise<EventFormState> {
  const parsed = readEvent(form);
  if ("error" in parsed) return parsed;

  let event: number;
  try {
    ({ id: event } = await approveDraft({
      supabase: await userSupabase(),
      imageStore: supabaseImageStore(serverSupabase()),
      id,
      input: parsed.input,
    }));
  } catch (error) {
    if (error instanceof DraftNotFound || error instanceof PermissionDenied || error instanceof DuplicateProducer) {
      return { error: error.message };
    }
    console.error(error);
    return { error: "Não foi possível aprovar o Rascunho." };
  }
  redirect(`/${parsed.input.city}/eventos/${event}`);
}

export async function approveDuplicate(id: number, city: string, eventId: number): Promise<void> {
  try {
    await approveAsDuplicate({
      supabase: await userSupabase(),
      imageStore: supabaseImageStore(serverSupabase()),
      id,
      eventId,
    });
  } catch (error) {
    if (!(error instanceof DraftNotFound)) throw error;
    redirect(`/curadoria/revisao?cidade=${city}`);
  }
  redirect(await eventPath(city, eventId));
}

export async function approveUpdate(
  id: number,
  city: string,
  eventId: number,
  _: EventFormState,
  form: FormData,
): Promise<EventFormState> {
  const parsed = readChanges(form);
  if ("error" in parsed) return parsed;

  try {
    await approveAsUpdate({
      supabase: await userSupabase(),
      imageStore: supabaseImageStore(serverSupabase()),
      id,
      city,
      eventId,
      changes: parsed.input,
    });
  } catch (error) {
    if (error instanceof DraftNotFound || error instanceof PermissionDenied || error instanceof DuplicateProducer) {
      return { error: error.message };
    }
    console.error(error);
    return { error: "Não foi possível atualizar o Evento." };
  }
  notifyChangesAfterResponse();
  redirect(await eventPath(city, eventId));
}

export async function reject(id: number, city: string, form: FormData): Promise<void> {
  const reason = String(form.get("reason") ?? "").slice(0, 1000);
  try {
    await rejectDraft({ supabase: await userSupabase(), imageStore: supabaseImageStore(serverSupabase()), id, reason });
  } catch (error) {
    if (error instanceof MissingReason) redirect(`/curadoria/revisao/${id}?motivo=falta`);
    if (!(error instanceof DraftNotFound)) throw error;
  }
  redirect(`/curadoria/revisao?cidade=${city}`);
}

export async function rejectSelected(city: string, ids: number[]): Promise<{ failed: true } | undefined> {
  let rejected: number;
  try {
    rejected = await rejectDrafts({
      supabase: await userSupabase(),
      imageStore: supabaseImageStore(serverSupabase()),
      ids: ids.filter(Number.isSafeInteger),
    });
  } catch (error) {
    console.error(error);
    return { failed: true };
  }
  redirect(`/curadoria/revisao?${new URLSearchParams({ cidade: city, rejeitados: String(rejected) })}`);
}

/** An Event taken down has no public page to go to. */
async function eventPath(city: string, id: number): Promise<string> {
  const event = await getCuratedEvent({ supabase: await userSupabase(), id });
  return event?.isPublished ? `/${city}/eventos/${id}` : `/curadoria/eventos/${id}`;
}
