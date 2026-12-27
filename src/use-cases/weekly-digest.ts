import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { slugify } from "@/lib/slug";
import { deliverClaimed, type Delivery, type DeliveryTotal, type PushSender } from "./push-delivery";

/** A phone that was off gets it until Saturday evening. */
const TTL_SECONDS = 48 * 60 * 60;

type ClaimedDigest = {
  subscription_id: number;
  key: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  city_name: string;
  city_slug: string;
  categories: string[];
  event_count: number;
  /** Of the first three Events. */
  titles: string[];
};

/**
 * Sends the weekend's Events in the Categories each device follows, in the Cities where it is Thursday, 18:00 or
 * later. Running again only sends what is missing.
 */
export function sendWeeklyDigests({
  supabase,
  clock,
  sender,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  sender: PushSender;
}): Promise<DeliveryTotal> {
  return deliverClaimed({
    supabase,
    clock,
    sender,
    kind: "digest",
    async claim(now, maxCount) {
      const { data, error } = await supabase.rpc("claim_weekly_digests", { at: now.toISOString(), max_count: maxCount });
      if (error) throw error;
      return (data as ClaimedDigest[]).map(toDelivery);
    },
  });
}

function toDelivery(digest: ClaimedDigest): Delivery {
  const others = digest.event_count - digest.titles.length;
  const events = others > 0 ? [...digest.titles, others === 1 ? "mais 1 Evento" : `mais ${others} Eventos`] : digest.titles;
  const filters = new URLSearchParams([
    ["quando", "fim-de-semana"],
    ...digest.categories.map((category) => ["categoria", slugify(category)]),
  ]);
  return {
    subscriptionId: digest.subscription_id,
    key: digest.key,
    target: { endpoint: digest.endpoint, p256dh: digest.p256dh, auth: digest.auth },
    message: {
      title: `Fim de semana em ${digest.city_name}`,
      body: new Intl.ListFormat("pt-BR").format(events),
      path: `/${digest.city_slug}?${filters}`,
      tag: "weekly-digest",
    },
    ttlSeconds: TTL_SECONDS,
  };
}
