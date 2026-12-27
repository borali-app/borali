import { webPushSender } from "@/adapters/web-push";
import { sendChangeNotices } from "@/use-cases/change-notices";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

/** Notices go out with the change itself (see notify-changes); this sends what failed then. */
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const sender = webPushSender();
  if (!sender) return Response.json({ error: "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not set" }, { status: 503 });
  return Response.json(await sendChangeNotices({ supabase: serverSupabase(), clock: systemClock, sender }));
}
