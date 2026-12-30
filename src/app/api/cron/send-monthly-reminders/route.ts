import { resend } from "@/adapters/resend";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";
import { sendMonthlyReminders } from "@/use-cases/monthly-reminders";

export const maxDuration = 300;

/** Runs on the first days of the month: the later ones reach who was missing. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const mailer = resend();
  if (!mailer) return Response.json({ error: "RESEND_API_KEY is not set" }, { status: 503 });
  return Response.json(await sendMonthlyReminders({ supabase: serverSupabase(), clock: systemClock, mailer }));
}
