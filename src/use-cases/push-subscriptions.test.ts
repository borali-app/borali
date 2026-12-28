import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createCity, createEvent } from "@/testing/test-agenda";
import { fakeClock } from "@/testing/fake-clock";
import { anonymousSupabase } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { InvalidSubscription, removeInactiveSubscriptions, removePushSubscription, syncPushSubscription } from "./push-subscriptions";
import { getFollowOptions, getSavedEvents } from "./saved-events";

const supabase = testSupabase();
const clock = fakeClock("2031-05-10T12:00:00Z");

async function setUp() {
  const city = await createCity(supabase);
  const event = (title: string, start: string) =>
    createEvent(supabase, { city, title, sessions: [{ start, venue: "Ribeira" }] });
  const input = {
    endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
    p256dh: randomBytes(65).toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
    city: city.slug,
    savedEvents: [] as number[],
    followedCategories: [] as number[],
  };
  const stored = async () => {
    const { data } = await supabase
      .from("push_subscription")
      .select("p256dh, auth, city(slug), created_at, last_active_at, push_subscription_event(event_id), push_subscription_category(category(name))")
      .eq("endpoint", input.endpoint)
      .maybeSingle();
    return data;
  };
  return { city, event, input, stored };
}

describe("syncPushSubscription", () => {
  it("mirrors the device, and each sync replaces the one before", async () => {
    const { city, event, input, stored } = await setUp();
    const [first, second] = [await event("A", "2031-06-01T23:00:00Z"), await event("B", "2031-06-02T23:00:00Z")];
    const { categories } = (await getFollowOptions({ supabase, city: city.slug }))!;
    const named = (name: string) => categories.find((category) => category.name === name)!.id;

    // An Event that no longer exists does not get in the way.
    const saved = { ...input, savedEvents: [first.id, 999_999_999], followedCategories: [named("Circo"), named("Dança")] };
    await syncPushSubscription({ supabase, clock, input: saved });
    expect(await stored()).toMatchObject({
      p256dh: input.p256dh,
      auth: input.auth,
      city: { slug: city.slug },
      last_active_at: "2031-05-10T12:00:00+00:00",
      push_subscription_event: [{ event_id: first.id }],
    });

    const later = fakeClock("2031-05-11T12:00:00Z");
    const changed = { ...input, savedEvents: [second.id], followedCategories: [named("Circo")] };
    await Promise.all([1, 2, 3].map(() => syncPushSubscription({ supabase, clock: later, input: changed })));
    expect(await stored()).toMatchObject({
      created_at: "2031-05-10T12:00:00+00:00",
      last_active_at: "2031-05-11T12:00:00+00:00",
      push_subscription_event: [{ event_id: second.id }],
      push_subscription_category: [{ category: { name: "Circo" } }],
    });

    await syncPushSubscription({ supabase, clock: later, input });
    expect(await stored()).toMatchObject({ push_subscription_event: [], push_subscription_category: [] });
  });

  it("only accepts the browsers' push services, so that the server never calls another address", async () => {
    const { input, stored } = await setUp();
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/x",
      "https://169.254.169.254/latest",
      "https://localhost/x",
      "https://fcm.googleapis.com.evil.test/x",
      "https://evilpush.apple.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://fcm.googleapis.com@evil.test/x",
      "x",
    ]) {
      await expect(syncPushSubscription({ supabase, clock, input: { ...input, endpoint } }), endpoint).rejects.toThrow(
        InvalidSubscription,
      );
    }
    for (const invalid of [
      { p256dh: "x" },
      { auth: "" },
      { city: "nowhere" },
      { savedEvents: ["1"] },
      { savedEvents: Array.from({ length: 301 }, (_, i) => i + 1) },
    ]) {
      const attempt = syncPushSubscription({ supabase, clock, input: { ...input, ...invalid } });
      await expect(attempt, JSON.stringify(invalid).slice(0, 40)).rejects.toThrow(InvalidSubscription);
    }
    await expect(syncPushSubscription({ supabase, clock, input: null })).rejects.toThrow(InvalidSubscription);
    expect(await stored()).toBeNull();

    for (const host of ["web.push.apple.com", "updates.push.services.mozilla.com", "wns2-par02p.notify.windows.com"]) {
      const endpoint = `https://${host}/${randomUUID()}`;
      await syncPushSubscription({ supabase, clock, input: { ...input, endpoint } });
      await removePushSubscription({ supabase, endpoint });
    }
  });

  it("is only for the server", async () => {
    const { input } = await setUp();
    await expect(
      anonymousSupabase().rpc("sync_push_subscription", { input: { ...input, city_id: 1, events: [], categories: [] }, at: "2031-01-01" }),
    ).resolves.toMatchObject({ error: { code: "42501" } });
  });
});

it("removePushSubscription deletes only that device", async () => {
  const [one, other] = [await setUp(), await setUp()];
  for (const { input } of [one, other]) await syncPushSubscription({ supabase, clock, input });

  await removePushSubscription({ supabase, endpoint: one.input.endpoint });

  expect(await one.stored()).toBeNull();
  expect(await other.stored()).not.toBeNull();
  await expect(removePushSubscription({ supabase, endpoint: { neq: "x" } })).rejects.toThrow(InvalidSubscription);
});

it("getSavedEvents brings the next ones by date, then those over, without those taken down", async () => {
  const { event } = await setUp();
  const over = await event("Over", "2031-05-01T23:00:00Z");
  const later = await event("Later", "2031-06-02T23:00:00Z");
  const sooner = await event("Sooner", "2031-06-01T23:00:00Z");
  const down = await event("Down", "2031-06-01T23:00:00Z");
  await supabase.from("event").update({ unpublished_at: "2031-05-01T00:00:00Z" }).eq("id", down.id);

  const ids = [over.id, later.id, sooner.id, down.id, "1); drop", -1, null];
  const events = await getSavedEvents({ supabase, clock, ids });

  expect(events.map(({ title, hasNext }) => [title, hasNext])).toEqual([
    ["Sooner", true],
    ["Later", true],
    ["Over", false],
  ]);
  expect(events[0]).toMatchObject({ session: new Date("2031-06-01T23:00:00Z"), city: { timeZone: "America/Fortaleza" } });
  expect(await getSavedEvents({ supabase, clock, ids: "x" })).toEqual([]);
});

describe("removeInactiveSubscriptions", () => {
  it("removes, with what it had, whoever has not been active for 90 days, and running again changes nothing", async () => {
    // Long before the other tests' subscriptions, which must survive.
    const active = async (day: string) => {
      const { event, input, stored } = await setUp();
      const { id } = await event("Show", "2031-06-01T23:00:00Z");
      await syncPushSubscription({ supabase, clock: fakeClock(day), input: { ...input, savedEvents: [id] } });
      return stored;
    };
    const forgotten = await active("2001-01-01T12:00:00Z");
    const recent = await active("2001-01-03T12:00:00Z");
    const now = fakeClock("2001-04-02T12:00:00Z");

    expect((await removeInactiveSubscriptions({ supabase, clock: now })).removed).toBe(1);
    expect(await forgotten()).toBeNull();
    expect(await recent()).not.toBeNull();
    expect((await removeInactiveSubscriptions({ supabase, clock: now })).removed).toBe(0);
    await supabase.from("push_subscription").delete().lt("last_active_at", "2002-01-01");
  });
});
