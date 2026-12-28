import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fakeClock } from "@/testing/fake-clock";
import { createCity, createEvent } from "@/testing/test-agenda";
import { anonymousSupabase, signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { PermissionDenied } from "./create-event";
import { postedAt } from "./instagram";
import { getProductMetrics } from "./product-metrics";

const admin = testSupabase();
/** A Wednesday. */
const clock = fakeClock("2031-05-14T15:00:00Z");

type City = Awaited<ReturnType<typeof createCity>>;

async function published(city: City, at: string | null, postedAt: string[] = []) {
  const { id } = await createEvent(admin, { city, title: "Show", sessions: [{ start: "2031-06-01T23:00:00Z" }] });
  await admin.from("event").update({ published_at: at }).eq("id", id).throwOnError();
  for (const posted_at of postedAt) {
    const { data: post } = await admin
      .from("collected_post")
      .insert({ city_id: city.id, instagram_id: randomUUID(), profile: "agenda", images: [], posted_at })
      .select("id")
      .single()
      .throwOnError();
    await admin.from("event_source").insert({ event_id: id, post_id: post.id }).throwOnError();
  }
}

async function subscription(city: City, lastActive: string) {
  await admin
    .from("push_subscription")
    .insert({
      endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
      p256dh: randomBytes(65).toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
      city_id: city.id,
      created_at: lastActive,
      last_active_at: lastActive,
    })
    .throwOnError();
}

describe("getProductMetrics", () => {
  it("counts by City the Events of each week, the time from post to publication and the active subscriptions", async () => {
    const city = await createCity(admin);
    const empty = await createCity(admin);
    const { supabase } = await signedInMember(admin, { role: "admin" });
    await Promise.all([
      // Sunday 23:30 and Monday 0:30 in the City, both already Monday in UTC.
      published(city, "2031-05-12T02:30:00Z", ["2031-05-11T22:30:00Z"]),
      // Two posts: the Event could have been published from the first one.
      published(city, "2031-05-12T03:30:00Z", ["2031-05-11T15:30:00Z", "2031-05-12T01:30:00Z"]),
      // Without a post, or with one that only came out later.
      published(city, "2031-05-13T12:00:00Z"),
      published(city, "2031-05-13T12:00:00Z", ["2031-05-13T20:00:00Z"]),
      // Out of the 8 weeks, or from before the date was kept.
      published(city, "2031-03-01T12:00:00Z", ["2031-01-01T12:00:00Z"]),
      published(city, null, ["2031-05-01T12:00:00Z"]),
      subscription(city, "2031-05-13T12:00:00Z"),
      subscription(city, "2031-01-01T12:00:00Z"),
    ]);

    const metrics = await getProductMetrics({ supabase, clock });
    const of = ({ slug }: City) => metrics.find((candidate) => candidate.slug === slug)!;

    expect(of(city)).toMatchObject({ hoursToPublish: 8, eventsFromPosts: 2, activeSubscriptions: 1 });
    expect(of(city).weeks).toHaveLength(8);
    expect(of(city).weeks.slice(0, 3)).toEqual([
      { start: "2031-05-12", publishedEvents: 3 },
      { start: "2031-05-05", publishedEvents: 1 },
      { start: "2031-04-28", publishedEvents: 0 },
    ]);
    expect(of(empty)).toMatchObject({ hoursToPublish: null, eventsFromPosts: 0, activeSubscriptions: 0 });
  });

  it("is refused to a Curator and to someone not signed in", async () => {
    const city = await createCity(admin);
    const { supabase } = await signedInMember(admin, { cities: [city] });
    await expect(getProductMetrics({ supabase, clock })).rejects.toThrow(PermissionDenied);
    await expect(getProductMetrics({ supabase: anonymousSupabase(), clock })).rejects.toThrow(PermissionDenied);
  });

  it("dates by itself an Event published now, and a Curator cannot change the date", async () => {
    const city = await createCity(admin);
    const { supabase } = await signedInMember(admin, { cities: [city] });
    const { id } = await createEvent(admin, { city, title: "Show", sessions: [{ start: "2031-06-01T23:00:00Z" }] });
    const { data } = await admin.from("event").select("published_at").eq("id", id).single();
    expect(Math.abs(Date.now() - Date.parse(data!.published_at))).toBeLessThan(60_000);
    const { error } = await supabase.from("event").update({ published_at: "2020-01-01" }).eq("id", id);
    expect(error?.code).toBe("42501");
  });
});

describe("postedAt", () => {
  it("reads the date from the code of the post", () => {
    expect(postedAt("DhbKVkfj3wz")?.toISOString()).toBe("2026-12-26T20:00:31.768Z");
    expect(postedAt("limite")).toBeNull();
    expect(postedAt("____________")).toBeNull();
  });
});
