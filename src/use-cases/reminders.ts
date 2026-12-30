import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { formatTime, formatVenue, TIME_NOT_INFORMED } from "@/lib/format";
import { deliverClaimed, type Delivery, type DeliveryTotal, type PushSender } from "./push-delivery";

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
  all_day: boolean;
  venue: string | null;
  municipality: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Sends the Reminders of the Sessions still to start today, in the Cities where it is 8:00 or later. Running again only
 * sends what is missing.
 */
export function sendReminders({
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
    kind: "reminder",
    async claim(now, maxCount) {
      const { data, error } = await supabase.rpc("claim_reminders", { at: now.toISOString(), max_count: maxCount });
      if (error) throw error;
      return (data as ClaimedReminder[]).map((reminder) => toDelivery(reminder, now));
    },
  });
}

function toDelivery(reminder: ClaimedReminder, now: Date): Delivery {
  const start = new Date(reminder.starts_at);
  // Without a time, it is worth telling all day long.
  const tooLate = start.getTime() + (reminder.all_day ? DAY_MS : 0);
  const venue = reminder.venue && formatVenue({ name: reminder.venue, municipality: reminder.municipality });
  return {
    subscriptionId: reminder.subscription_id,
    key: reminder.key,
    target: { endpoint: reminder.endpoint, p256dh: reminder.p256dh, auth: reminder.auth },
    message: {
      title: reminder.title,
      body: [reminder.all_day ? `Hoje, ${TIME_NOT_INFORMED}` : `Hoje, às ${formatTime(start, reminder.time_zone)}`, venue].filter(Boolean).join(" · "),
      path: `/${reminder.city_slug}/eventos/${reminder.event_id}`,
      tag: `event-${reminder.event_id}`,
    },
    // A phone that was off does not get it after the Session starts.
    ttlSeconds: Math.max(60, Math.floor((tooLate - now.getTime()) / 1000)),
  };
}
