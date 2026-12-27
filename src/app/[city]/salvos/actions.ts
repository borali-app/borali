"use server";

import {
  InvalidSubscription,
  removePushSubscription,
  syncPushSubscription,
  type PushSubscriptionInput,
} from "@/use-cases/push-subscriptions";
import { RateLimited } from "@/use-cases/rate-limit";
import { getSavedEvents, type SavedEventDetails } from "@/use-cases/saved-events";
import { systemClock } from "@/lib/clock";
import { limitVisitor } from "@/lib/rate-limit";
import { serverSupabase } from "@/lib/server-supabase";

// Open to anyone: whatever arrives here is checked by the use cases.

export async function fetchSavedEvents(ids: number[]): Promise<SavedEventDetails[]> {
  return getSavedEvents({ supabase: serverSupabase(), clock: systemClock, ids });
}

export async function syncPush(input: PushSubscriptionInput): Promise<{ error?: string }> {
  try {
    await limitVisitor("pushSync");
    await syncPushSubscription({ supabase: serverSupabase(), clock: systemClock, input });
    return {};
  } catch (error) {
    if (error instanceof RateLimited) return { error: error.message };
    if (error instanceof InvalidSubscription) return { error: "Este navegador não é compatível com as notificações." };
    throw error;
  }
}

/** Without a limit: turning notifications off always works. */
export async function removePush(endpoint: string): Promise<void> {
  try {
    await removePushSubscription({ supabase: serverSupabase(), endpoint });
  } catch (error) {
    if (!(error instanceof InvalidSubscription)) throw error;
  }
}
