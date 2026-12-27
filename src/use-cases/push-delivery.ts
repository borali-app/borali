import type { SupabaseClient } from "@supabase/supabase-js";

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

const AT_ONCE = 25;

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
