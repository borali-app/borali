import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";
import { setMonthlyReminder } from "@/use-cases/monthly-reminders";

/** Called by the mail app's own "unsubscribe" button. The answer does not tell whether the link was valid. */
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("codigo") ?? "";
  await setMonthlyReminder({ supabase: serverSupabase(), clock: systemClock, token, isOn: false });
  return new Response(null, { status: 204 });
}
