import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { PermissionDenied } from "./create-event";

const RLS_DENIED = "42501";

export type CityMetrics = {
  slug: string;
  name: string;
  /** The last 8, newest first. `start` is a Monday, as YYYY-MM-DD in the City's time zone. */
  weeks: { start: string; publishedEvents: number }[];
  /** Average, in the same weeks, among the Events that came from a post. null without any. */
  hoursToPublish: number | null;
  eventsFromPosts: number;
  activeSubscriptions: number;
};

type Row = {
  slug: string;
  name: string;
  weeks: CityMetrics["weeks"];
  hours_to_publish: number | null;
  events_from_posts: number;
  active_subscriptions: number;
};

/** For Admins only: the database refuses anyone else. */
export async function getProductMetrics({
  supabase,
  clock,
}: {
  supabase: SupabaseClient;
  clock: Clock;
}): Promise<CityMetrics[]> {
  const { data, error } = await supabase.rpc("product_metrics", { at: clock.now().toISOString() });
  if (error) throw error.code === RLS_DENIED ? new PermissionDenied() : error;

  return (data as Row[]).map((row) => ({
    slug: row.slug,
    name: row.name,
    weeks: row.weeks,
    hoursToPublish: row.hours_to_publish,
    eventsFromPosts: row.events_from_posts,
    activeSubscriptions: row.active_subscriptions,
  }));
}
