import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";

export type Heartbeat = {
  registeredAt: Date;
};

export async function recordHeartbeat({
  supabase,
  clock,
}: {
  supabase: SupabaseClient;
  clock: Clock;
}): Promise<Heartbeat> {
  const { data, error } = await supabase
    .from("heartbeat")
    .insert({ registered_at: clock.now().toISOString() })
    .select("registered_at")
    .single();
  if (error) throw error;
  return { registeredAt: new Date(data.registered_at) };
}
