"use server";

import { PAGE_REQUEST_ACTION, turnstile } from "@/adapters/turnstile";
import { systemClock } from "@/lib/clock";
import { limitVisitor } from "@/lib/rate-limit";
import { serverSupabase } from "@/lib/server-supabase";
import { requestOrigin } from "@/lib/session";
import { InvalidPageRequest, requestPage } from "@/use-cases/page-requests";
import { RateLimited } from "@/use-cases/rate-limit";

export type PageRequestState = { sent?: true; error?: string };

export async function sendPageRequest(
  city: string,
  producerId: number | null,
  _: PageRequestState,
  form: FormData,
): Promise<PageRequestState> {
  const field = (name: string) => String(form.get(name) ?? "");
  try {
    await limitVisitor("pageRequest");
    const captcha = turnstile();
    if (captcha) {
      const { hostname } = new URL(await requestOrigin());
      if (!(await captcha.verify(field("captcha"), { action: PAGE_REQUEST_ACTION, hostname }))) {
        return { error: "Não foi possível confirmar que você é uma pessoa. Tente de novo." };
      }
    }
    await requestPage({
      supabase: serverSupabase(),
      clock: systemClock,
      city: String(city),
      input: {
        producerId: Number.isSafeInteger(producerId) ? producerId : null,
        producerName: field("producer"),
        personName: field("name"),
        email: field("email"),
        social: field("social"),
      },
    });
  } catch (error) {
    if (error instanceof RateLimited || error instanceof InvalidPageRequest) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível enviar o pedido agora." };
  }
  return { sent: true };
}
