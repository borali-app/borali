import type { SupabaseClient } from "@supabase/supabase-js";
import { MailLimitReached, type Mailer } from "@/adapters/resend";
import type { Clock } from "@/lib/clock";
import { SITE_URL } from "@/lib/site";
import { wallTimeInZone } from "@/lib/time-zone";

/** Resend's free plan sends 100 emails a day: this leaves room for the approvals of page requests. */
const MAX_PER_RUN = 80;
/** Resend also limits how many go out per second. */
const PAUSE_MS = 600;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Invites whoever takes care of a Producer's page to send their Events, once a month each. Running again in the same
 * month reaches only who is still missing: those that failed, or that did not fit in the day's limit.
 */
export async function sendMonthlyReminders({
  supabase,
  clock,
  mailer,
  maxCount = MAX_PER_RUN,
  pauseMs = PAUSE_MS,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  mailer: Mailer;
  maxCount?: number;
  pauseMs?: number;
}): Promise<{ sent: number; failed: number }> {
  const month = `${wallTimeInZone(clock.now(), "America/Fortaleza").slice(0, 7)}-01`;
  const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(month));
  const failed: string[] = [];
  let sent = 0;
  while (sent + failed.length < maxCount) {
    // One at a time: if the job stops halfway, nobody else is left recorded without an email.
    const { data, error } = await supabase
      .rpc("claim_monthly_reminder", { month })
      .maybeSingle<{ email: string; token: string; producers: string[] }>();
    if (error) throw error;
    if (!data) break;
    try {
      await mailer.send(reminderEmail({ ...data, month, monthName }));
      sent++;
    } catch (cause) {
      // Without the address.
      console.error("A monthly reminder was not sent", cause instanceof Error ? cause.message : cause);
      failed.push(data.email);
      if (cause instanceof MailLimitReached) break;
    }
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  // Only at the end, or this same run would keep taking them.
  if (failed.length > 0) {
    const { error } = await supabase
      .from("monthly_reminder")
      .update({ last_month: null })
      .in("email", failed)
      .eq("last_month", month);
    if (error) throw error;
  }
  return { sent, failed: failed.length };
}

function reminderEmail({
  email,
  token,
  producers,
  month,
  monthName,
}: {
  email: string;
  token: string;
  producers: string[];
  month: string;
  monthName: string;
}) {
  const names = new Intl.ListFormat("pt-BR").format(producers);
  return {
    to: email,
    subject: `Sua programação de ${monthName} no Borali`,
    text: [
      "Olá!",
      `Já dá para colocar na agenda do Borali o que ${names} vai fazer em ${monthName}. Se puder, envie cada Evento com pelo menos 5 dias de antecedência.`,
      `Para enviar, entre com este e-mail em ${SITE_URL}/produtor`,
      "Se algo mudou em um Evento já publicado, é por lá que você avisa também.",
      `Você recebe este lembrete uma vez por mês porque cuida de uma página no Borali. Para não receber mais: ${SITE_URL}/lembretes/desligar?codigo=${token}`,
    ].join("\n\n"),
    idempotencyKey: `monthly-reminder/${month}/${token}`,
    unsubscribeUrl: `${SITE_URL}/api/lembretes/desligar?codigo=${token}`,
  };
}

/** Whether the link's owner receives the reminders; null when the link is not valid (anymore). */
export async function getMonthlyReminder({
  supabase,
  token,
}: {
  supabase: SupabaseClient;
  token: string;
}): Promise<{ isOn: boolean } | null> {
  if (!UUID.test(token)) return null;
  const { data, error } = await supabase
    .from("monthly_reminder")
    .select("opted_out_at")
    .eq("token", token)
    .maybeSingle<{ opted_out_at: string | null }>();
  if (error) throw error;
  return data && { isOn: data.opted_out_at === null };
}

/** Whoever has the link decides: it only went to that person's email. Returns whether the link is valid. */
export async function setMonthlyReminder({
  supabase,
  clock,
  token,
  isOn,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  token: string;
  isOn: boolean;
}): Promise<boolean> {
  if (!UUID.test(token)) return false;
  const { data, error } = await supabase
    .from("monthly_reminder")
    .update({ opted_out_at: isOn ? null : clock.now().toISOString() })
    .eq("token", token)
    .select("token");
  if (error) throw error;
  return data.length > 0;
}
