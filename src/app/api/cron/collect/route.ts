import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { withInterval, geminiExtractor } from "@/adapters/gemini";
import { instagramMeta } from "@/adapters/instagram-meta";
import { collectPosts, extractPending } from "@/use-cases/collection";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

// Hobby plan limit; extraction stops earlier, with some slack, and the rest is left for the next run.
export const maxDuration = 300;
const EXTRACTION_BUDGET_MS = 240_000;
const EXTRACTION_INTERVAL_MS = 6_000;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const start = systemClock.now();
  const supabase = serverSupabase();
  const imageStore = supabaseImageStore(supabase);
  const instagram = instagramMeta();
  const extractor = withInterval(geminiExtractor(), EXTRACTION_INTERVAL_MS);
  const { data: cities, error } = await supabase.from("city").select("slug").order("id");
  if (error) throw error;

  const result: Record<string, object> = {};
  for (const { slug } of cities) {
    const collection = instagram
      ? await collectPosts({ supabase, imageStore, instagram, clock: systemClock, city: slug })
      : null;
    result[slug] = { collection, extraction: null };
  }
  // Extracts after collecting every City, so that none goes uncollected for lack of time.
  const deadline = new Date(start.getTime() + EXTRACTION_BUDGET_MS);
  for (const { slug } of cities) {
    const extraction = await extractPending({ supabase, imageStore, extractor, clock: systemClock, city: slug, deadline });
    result[slug] = { ...result[slug], extraction };
  }
  return Response.json(result);
}
