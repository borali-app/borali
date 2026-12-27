import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createCity } from "@/testing/test-agenda";
import { fakeClock } from "@/testing/fake-clock";
import { anonymousSupabase, signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { enforceRateLimit, RateLimited, removeOldRateLimits } from "./rate-limit";

const supabase = testSupabase();
const start = Date.parse("2030-05-10T12:00:00Z");
const after = (minutes: number) => fakeClock(new Date(start + minutes * 60_000).toISOString());

const consume = (subject: string, minutes = 0, action: "signIn" | "venueSearch" = "signIn") =>
  enforceRateLimit({ supabase, clock: after(minutes), action, subject });
const consumeTimes = async (times: number, subject: string, minutes = 0) => {
  for (let i = 0; i < times; i++) await consume(subject, minutes);
};

describe("enforceRateLimit", () => {
  it("allows up to the limit and then says how long to wait", async () => {
    const subject = randomUUID();
    await consumeTimes(10, subject);

    await expect(consume(subject, 5)).rejects.toThrow("Muitas tentativas em pouco tempo. Tente de novo em 10 minutos.");
    await expect(consume(subject, 14.5)).rejects.toThrow("Tente de novo em 1 minuto.");
  });

  it("starts over when the window ends", async () => {
    const subject = randomUUID();
    await consumeTimes(10, subject);
    await expect(consume(subject, 14)).rejects.toThrow(RateLimited);

    await consumeTimes(10, subject, 15);
    await expect(consume(subject, 16)).rejects.toThrow(RateLimited);
  });

  it("counts each person and action apart", async () => {
    const subject = randomUUID();
    await consumeTimes(10, subject);
    await consume(randomUUID());
    await consume(subject, 0, "venueSearch");
    await expect(consume(subject)).rejects.toThrow(RateLimited);
  });

  it("lets no extra use through when they come at once", async () => {
    const subject = randomUUID();
    const results = await Promise.allSettled(Array.from({ length: 15 }, () => consume(subject)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(10);
  });

  it("denies when the database does not answer", async () => {
    // Nobody but the server can count or see the uses.
    const curator = await signedInMember(supabase, { cities: [await createCity(supabase)] });
    for (const client of [anonymousSupabase(), curator.supabase]) {
      const attempt = enforceRateLimit({ supabase: client, clock: after(0), action: "signIn", subject: randomUUID() });
      await expect(attempt).rejects.toMatchObject({ code: "42501" });
      expect((await client.from("rate_limit").select("key")).error).not.toBeNull();
    }
  });
});

it("removeOldRateLimits keeps the current windows", async () => {
  // Long before any other test's data.
  const clock = (instant: string) => fakeClock(instant);
  const [old, current] = [randomUUID(), randomUUID()];
  await enforceRateLimit({ supabase, clock: clock("2020-01-01T00:00:00Z"), action: "signIn", subject: old });
  await enforceRateLimit({ supabase, clock: clock("2020-01-02T12:00:00Z"), action: "signIn", subject: current });

  await removeOldRateLimits({ supabase, clock: clock("2020-01-02T12:30:00Z") });

  const { data } = await supabase.from("rate_limit").select("key").in("key", [`signIn:${old}`, `signIn:${current}`]);
  expect(data).toEqual([{ key: `signIn:${current}` }]);
});
