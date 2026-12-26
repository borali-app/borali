import { describe, expect, it } from "vitest";
import { testSupabase } from "@/testing/test-supabase";
import { fakeClock } from "@/testing/fake-clock";
import { recordHeartbeat } from "./record-heartbeat";

describe("recordHeartbeat", () => {
  it("stores the heartbeat in the database with the clock's time", async () => {
    const heartbeat = await recordHeartbeat({
      supabase: testSupabase(),
      clock: fakeClock("2026-12-01T11:00:00Z"),
    });

    expect(heartbeat.registeredAt).toEqual(new Date("2026-12-01T11:00:00Z"));
  });
});
