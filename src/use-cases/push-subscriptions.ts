import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Clock } from "@/lib/clock";
import { SAVED_EVENTS_LIMIT } from "@/lib/device-data";

export class InvalidSubscription extends Error {}

/** The device tells it is in use once a day, when Borali is open. The metrics' SQL counts the same period. */
const INACTIVE_AFTER_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * The push services of the browsers. The server will send requests to this address, which comes from the visitor:
 * anything else could point to an internal one.
 */
const PUSH_SERVICES = [
  /^fcm\.googleapis\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/,
];

const endpointSchema = z
  .string()
  .max(2000)
  .refine((endpoint) => {
    if (!URL.canParse(endpoint)) return false;
    const { protocol, hostname, port, username } = new URL(endpoint);
    return protocol === "https:" && !port && !username && PUSH_SERVICES.some((service) => service.test(hostname));
  });
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  // A P-256 public key (65 bytes) and a 16-byte secret, in base64url.
  p256dh: z.string().regex(/^[\w-]{87}=?$/),
  auth: z.string().regex(/^[\w-]{22}(==)?$/),
  city: z.string().max(100),
  savedEvents: z.array(id).max(SAVED_EVENTS_LIMIT),
  followedCategories: z.array(id).max(100),
});

export type PushSubscriptionInput = z.infer<typeof subscriptionSchema>;

/** Records the device's subscription, or replaces what it had. Whoever knows the endpoint is the device itself. */
export async function syncPushSubscription({
  supabase,
  clock,
  input,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  /** Straight from the visitor. */
  input: unknown;
}): Promise<void> {
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) throw new InvalidSubscription(z.prettifyError(parsed.error));
  const { city: slug, savedEvents, followedCategories, ...keys } = parsed.data;

  const { data: city, error: cityError } = await supabase.from("city").select("id").eq("slug", slug).maybeSingle();
  if (cityError) throw cityError;
  if (!city) throw new InvalidSubscription("City not found");

  const { error } = await supabase.rpc("sync_push_subscription", {
    input: { ...keys, city_id: city.id, events: savedEvents, categories: followedCategories },
    at: clock.now().toISOString(),
  });
  if (error) throw error;
}

export async function removePushSubscription({
  supabase,
  endpoint,
}: {
  supabase: SupabaseClient;
  endpoint: unknown;
}): Promise<void> {
  const parsed = endpointSchema.safeParse(endpoint);
  if (!parsed.success) throw new InvalidSubscription("Invalid endpoint");
  const { error } = await supabase.from("push_subscription").delete().eq("endpoint", parsed.data);
  if (error) throw error;
}

/** As the privacy policy promises. Whoever comes back later is subscribed again by the next daily sync. */
export async function removeInactiveSubscriptions({
  supabase,
  clock,
}: {
  supabase: SupabaseClient;
  clock: Clock;
}): Promise<{ removed: number }> {
  const { count, error } = await supabase
    .from("push_subscription")
    .delete({ count: "exact" })
    .lt("last_active_at", new Date(clock.now().getTime() - INACTIVE_AFTER_MS).toISOString());
  if (error) throw error;
  return { removed: count ?? 0 };
}
