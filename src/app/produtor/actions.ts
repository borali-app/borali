"use server";

import { redirect } from "next/navigation";
import { readProducer } from "@/app/curadoria/produtores/read-producer";
import type { ProducerFormState } from "@/app/producer-form";
import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { readChangeRequest, readSubmission } from "@/app/curadoria/eventos/read-event";
import { systemClock } from "@/lib/clock";
import { notifyChangesAfterResponse } from "@/lib/notify-changes";
import { limitProducerAccount } from "@/lib/rate-limit";
import { serverSupabase } from "@/lib/server-supabase";
import { userSupabase } from "@/lib/session";
import { PermissionDenied } from "@/use-cases/create-event";
import { requestEventChange } from "@/use-cases/event-change-requests";
import { RateLimited } from "@/use-cases/rate-limit";
import { InvalidSubmission, submitEvent } from "@/use-cases/submissions";
import { InvalidProducer, ProducerNotFound, updateProducer } from "@/use-cases/producers";

export async function saveOwnProducer(id: number, _: ProducerFormState, form: FormData): Promise<ProducerFormState> {
  try {
    await updateProducer({ supabase: await userSupabase(), id, input: readProducer(form) });
  } catch (error) {
    if (error instanceof InvalidProducer || error instanceof ProducerNotFound) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível salvar a página." };
  }
  redirect("/produtor?salvo=1");
}

export async function sendEvent(producerId: number, _: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const parsed = readSubmission(form);
  if ("error" in parsed) return parsed;
  let isPublished: boolean;
  try {
    await limitProducerAccount("submission");
    ({ isPublished } = await submitEvent({
      supabase: await userSupabase(),
      admin: serverSupabase(),
      imageStore: supabaseImageStore(serverSupabase()),
      clock: systemClock,
      input: { ...parsed.input, producerId },
    }));
  } catch (error) {
    if (error instanceof InvalidSubmission || error instanceof PermissionDenied || error instanceof RateLimited) {
      return { error: error.message };
    }
    console.error(error);
    return { error: "Não foi possível enviar o Evento. Tente de novo." };
  }
  redirect(isPublished ? "/produtor?publicado=1" : "/produtor?enviado=1");
}

export async function sendChange(
  producerId: number,
  eventId: number,
  _: { error?: string },
  form: FormData,
): Promise<{ error?: string }> {
  const parsed = readChangeRequest(form);
  if ("error" in parsed) return parsed;
  let isApplied: boolean;
  try {
    await limitProducerAccount("submission");
    ({ isApplied } = await requestEventChange({
      supabase: await userSupabase(),
      admin: serverSupabase(),
      imageStore: supabaseImageStore(serverSupabase()),
      clock: systemClock,
      input: { ...parsed.input, producerId, eventId },
    }));
  } catch (error) {
    if (error instanceof InvalidSubmission || error instanceof PermissionDenied || error instanceof RateLimited) {
      return { error: error.message };
    }
    console.error(error);
    return { error: "Não foi possível enviar as mudanças. Tente de novo." };
  }
  if (isApplied) notifyChangesAfterResponse();
  redirect(isApplied ? "/produtor?mudou=1" : "/produtor?pedido=1");
}
