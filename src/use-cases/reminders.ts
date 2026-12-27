import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { formatTime, formatVenue } from "@/lib/format";
import { deliver, forgetFailed, type Delivery, type PushSender } from "./push-delivery";

const BATCH = 200;
/** Less than the function's 300 s, leaving time for the last batch. */
const MAX_DURATION = 240_000;
const RECORD_DAYS = 30;

type ClaimedReminder = {
  subscription_id: number;
  key: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  event_id: number;
  title: string;
  city_slug: string;
  time_zone: string;
  starts_at: string;
  venue: string | null;
  municipality: string | null;
};

/**
 * Sends the Reminders of the Sessions still to start today, in each City's time zone. Running again only sends what
 * is missing.
 */
export async function sendReminders({
  supabase,
  clock,
  sender,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  sender: PushSender;
}): Promise<{ sent: number; expired: number; failed: number }> {
  const start = clock.now();
  const total = { sent: 0, expired: 0 };
  const failed: Delivery[] = [];
  while (clock.now().getTime() - start.getTime() < MAX_DURATION) {
    const now = clock.now();
    const { data, error } = await supabase.rpc("claim_reminders", { at: now.toISOString(), max_count: BATCH });
    if (error) throw error;
    const reminders = data as ClaimedReminder[];
    if (reminders.length === 0) break;
    const deliveries = reminders.map((reminder) => toDelivery(reminder, now));
    const result = await deliver({ supabase, sender, deliveries });
    total.sent += result.sent;
    total.expired += result.expired;
    failed.push(...result.failed);
  }
  // Only at the end, or this same run would keep taking them.
  await forgetFailed(supabase, failed);

  const old = new Date(start.getTime() - RECORD_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("sent_notification").delete().lt("sent_at", old);
  if (error) throw error;
  return { ...total, failed: failed.length };
}

function toDelivery(reminder: ClaimedReminder, now: Date): Delivery {
  const start = new Date(reminder.starts_at);
  const venue = reminder.venue && formatVenue({ name: reminder.venue, municipality: reminder.municipality });
  return {
    subscriptionId: reminder.subscription_id,
    key: reminder.key,
    target: { endpoint: reminder.endpoint, p256dh: reminder.p256dh, auth: reminder.auth },
    message: {
      title: reminder.title,
      body: [`Hoje, às ${formatTime(start, reminder.time_zone)}`, venue].filter(Boolean).join(" · "),
      path: `/${reminder.city_slug}/eventos/${reminder.event_id}`,
      tag: `event-${reminder.event_id}`,
    },
    // A phone that was off does not get it after the Session starts.
    ttlSeconds: Math.max(60, Math.floor((start.getTime() - now.getTime()) / 1000)),
  };
}
