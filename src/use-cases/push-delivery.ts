import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";

export type PushMessage = {
  title: string;
  body: string;
  /** Page to open on touch, on this site. */
  path: string;
  /** A new notification with the same tag replaces the one on the screen. */
  tag: string;
};

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

export type PushSender = {
  /** "expired" when the subscription no longer exists. Throws when it did not work this time. */
  send(target: PushTarget, message: PushMessage, options: { ttlSeconds: number }): Promise<"sent" | "expired">;
};

/** A notification already recorded in sent_notification. */
export type Delivery = {
  subscriptionId: number;
  key: string;
  target: PushTarget;
  message: PushMessage;
  ttlSeconds: number;
};

export type DeliveryResult = { sent: number; expired: number; failed: Delivery[] };

export type DeliveryTotal = { sent: number; expired: number; failed: number };

const AT_ONCE = 25;
const BATCH = 200;
/** Less than the function's 300 s, leaving time for the last batch. */
const MAX_DURATION = 240_000;
const RECORD_DAYS = 30;

/**
 * Sends, batch by batch, what `claim` takes and records in sent_notification, until there is nothing left. null is for
 * one recorded that has nothing to tell.
 */
export async function deliverClaimed({
  supabase,
  clock,
  sender,
  kind,
  claim,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  sender: PushSender;
  /** What the keys start with. */
  kind: "reminder" | "digest" | "change";
  claim: (now: Date, maxCount: number) => Promise<(Delivery | null)[]>;
}): Promise<DeliveryTotal> {
  const start = clock.now();
  const total = { sent: 0, expired: 0 };
  const failed: Delivery[] = [];
  while (clock.now().getTime() - start.getTime() < MAX_DURATION) {
    const claimed = await claim(clock.now(), BATCH);
    if (claimed.length === 0) break;
    const deliveries = claimed.filter((delivery) => delivery !== null);
    const result = await deliver({ supabase, sender, deliveries });
    total.sent += result.sent;
    total.expired += result.expired;
    failed.push(...result.failed);
  }
  // Only at the end, or this same run would keep taking them.
  await forgetFailed(supabase, failed);

  const old = new Date(start.getTime() - RECORD_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("sent_notification").delete().like("key", `${kind}:%`).lt("sent_at", old);
  if (error) throw error;
  return { ...total, failed: failed.length };
}

/** Sends them all, a few at a time, and deletes the expired subscriptions. One failure does not stop the others. */
export async function deliver({
  supabase,
  sender,
  deliveries,
}: {
  supabase: SupabaseClient;
  sender: PushSender;
  deliveries: Delivery[];
}): Promise<DeliveryResult> {
  const result: DeliveryResult = { sent: 0, expired: 0, failed: [] };
  const queue = [...deliveries];
  const expired = new Set<number>();
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let delivery = queue.shift(); delivery; delivery = queue.shift()) {
        try {
          const outcome = await sender.send(delivery.target, delivery.message, { ttlSeconds: delivery.ttlSeconds });
          if (outcome === "sent") result.sent++;
          else expired.add(delivery.subscriptionId);
        } catch (error) {
          // Without the endpoint, which is what lets someone write to the device.
          console.error(`Push ${delivery.key} failed`, error instanceof Error ? error.message : error);
          result.failed.push(delivery);
        }
      }
    }),
  );
  if (expired.size > 0) {
    const { error } = await supabase.from("push_subscription").delete().in("id", [...expired]);
    if (error) throw error;
  }
  result.expired = expired.size;
  return result;
}

/** Lets another run try again those that failed. */
export async function forgetFailed(supabase: SupabaseClient, failed: Delivery[]): Promise<void> {
  const byKey = Map.groupBy(failed, ({ key }) => key);
  for (const [key, deliveries] of byKey) {
    const { error } = await supabase
      .from("sent_notification")
      .delete()
      .eq("key", key)
      .in("subscription_id", deliveries.map(({ subscriptionId }) => subscriptionId));
    if (error) throw error;
  }
}
