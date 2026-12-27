import { webPushSender } from "@/adapters/web-push";
import { sendWeeklyDigests } from "@/use-cases/weekly-digest";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const sender = webPushSender();
  if (!sender) return Response.json({ error: "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not set" }, { status: 503 });
  return Response.json(await sendWeeklyDigests({ supabase: serverSupabase(), clock: systemClock, sender }));
}
