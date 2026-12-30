import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** How many uses each action allows, per person or IP, in each time window. */
const limits = {
  /** Gemini and Instagram: pasting a post link and extracting again. */
  extraction: { max: 30, seconds: HOUR },
  /** Events sent by a Producer account. */
  submission: { max: 20, seconds: 24 * HOUR },
  /** Per IP: asking for a Producer's page. */
  pageRequest: { max: 10, seconds: 24 * HOUR },
  /** Google Places. */
  venueSearch: { max: 60, seconds: HOUR },
  /**
   * Per IP, by link or Google. Never per email: this counts before the captcha, so anyone could lock a Curator out.
   * Supabase Auth already spaces out the links sent to the same email.
   */
  signIn: { max: 10, seconds: 15 * MINUTE },
  /** Per IP: many phones share the same one on mobile networks. */
  pushSync: { max: 300, seconds: HOUR },
} as const;

export type LimitedAction = keyof typeof limits;

export class RateLimited extends Error {
  constructor(seconds: number) {
    const minutes = Math.ceil(seconds / MINUTE);
    super(`Muitas tentativas em pouco tempo. Tente de novo em ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`);
  }
}

/**
 * Counts one more use of the action and throws RateLimited above the limit. Call it before any external service.
 * Without an answer from the database it throws too: the action does not run unchecked. Needs the secret key.
 */
export async function enforceRateLimit({
  supabase,
  clock,
  action,
  subject,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  action: LimitedAction;
  /** Who is acting, already hashed when it is personal data. */
  subject: string;
}): Promise<void> {
  const { max, seconds } = limits[action];
  const { data: wait, error } = await supabase.rpc("consume_rate_limit", {
    limit_key: `${action}:${subject}`,
    max_hits: max,
    window_seconds: seconds,
    at: clock.now().toISOString(),
  });
  if (error) throw error;
  if (wait !== 0) throw new RateLimited(wait);
}

/** No window is longer than a day. */
export async function removeOldRateLimits({ supabase, clock }: { supabase: SupabaseClient; clock: Clock }): Promise<void> {
  const yesterday = new Date(clock.now().getTime() - 24 * HOUR * 1000).toISOString();
  const { error } = await supabase.from("rate_limit").delete().lt("window_started_at", yesterday);
  if (error) throw error;
}
