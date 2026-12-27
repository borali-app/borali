import { removeOldRateLimits } from "@/use-cases/rate-limit";
import { recordHeartbeat } from "@/use-cases/record-heartbeat";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabase = serverSupabase();
  const heartbeat = await recordHeartbeat({ supabase, clock: systemClock });
  await removeOldRateLimits({ supabase, clock: systemClock });
  return Response.json(heartbeat);
}
