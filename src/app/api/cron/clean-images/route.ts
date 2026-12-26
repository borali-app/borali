import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { removePastEventImages } from "@/use-cases/past-events";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabase = serverSupabase();
  return Response.json(
    await removePastEventImages({ supabase, imageStore: supabaseImageStore(supabase), clock: systemClock }),
  );
}
