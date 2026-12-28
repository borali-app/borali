import { removeInactiveSubscriptions } from "@/use-cases/push-subscriptions";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  return Response.json(await removeInactiveSubscriptions({ supabase: serverSupabase(), clock: systemClock }));
}
