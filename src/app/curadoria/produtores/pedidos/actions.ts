"use server";

import { refresh } from "next/cache";
import { resend } from "@/adapters/resend";
import { systemClock } from "@/lib/clock";
import { requestOrigin, userSupabase } from "@/lib/session";
import { approvePageRequest, declinePageRequest, PageRequestNotFound } from "@/use-cases/page-requests";
import { DuplicateProducer } from "@/use-cases/producers";

type Result = { message?: string; error?: string };

export async function approveRequest(id: number, producerId: number | null): Promise<Result> {
  let approved;
  try {
    approved = await approvePageRequest({
      supabase: await userSupabase(),
      mailer: resend(),
      id: Number(id),
      producerId: producerId === null ? null : Number(producerId),
      signInUrl: `${await requestOrigin()}/entrar`,
    });
  } catch (error) {
    return failure(error, "Não foi possível aprovar o pedido.");
  }
  refresh();
  const { email, producerName, notified } = approved;
  return {
    message: `${email} já pode entrar e cuidar da página de ${producerName}. ${
      notified ? "Avisamos por e-mail." : "O e-mail de aviso não foi enviado: avise a pessoa para entrar em /entrar."
    }`,
  };
}

export async function declineRequest(id: number): Promise<Result> {
  try {
    await declinePageRequest({ supabase: await userSupabase(), clock: systemClock, id: Number(id) });
  } catch (error) {
    return failure(error, "Não foi possível recusar o pedido.");
  }
  refresh();
  return { message: "Pedido recusado. A pessoa não é avisada." };
}

function failure(error: unknown, message: string): Result {
  if (error instanceof PageRequestNotFound || error instanceof DuplicateProducer) return { error: error.message };
  console.error(error);
  return { error: message };
}
