import { expect, it } from "vitest";
import { createCity, createEvent } from "@/testing/test-agenda";
import { anonymousSupabase, signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";

const admin = testSupabase();
const DENIED = "42501";

const tables = [
  "category", "city", "collected_post", "draft", "event", "event_category", "event_change", "event_producer",
  "event_source", "format", "heartbeat", "member", "member_city", "monthly_reminder", "page_request", "producer", "producer_account", "push_subscription",
  "push_subscription_category", "push_subscription_event", "rate_limit", "recurrence", "region",
  "sent_notification", "session", "source_profile", "submission", "venue",
];

it("someone not signed in has no permission on any table", async () => {
  const anonymous = anonymousSupabase();
  for (const table of tables) {
    expect((await anonymous.from(table).select()).error?.code, table).toBe(DENIED);
    expect((await anonymous.from(table).delete().not("ctid", "is", null)).error, table).not.toBeNull();
  }
});

it("a Curator changes only what the app needs, even in their own City", async () => {
  const city = await createCity(admin);
  const { supabase, email } = await signedInMember(admin, { cities: [city] });
  const { id } = await createEvent(admin, {
    city,
    title: "Show",
    sessions: [{ start: "2031-03-25T23:00:00Z", venue: "Ribeira" }],
  });
  const { data: post } = await admin
    .from("collected_post")
    .insert({ city_id: city.id, instagram_id: crypto.randomUUID(), profile: "agenda", images: [] })
    .select("id")
    .single();

  const refused = {
    "move an Event to another City": supabase.from("event").update({ city_id: city.id }).eq("id", id),
    "delete an Event": supabase.from("event").delete().eq("id", id),
    "change the Instagram id of a Post": supabase.from("collected_post").update({ instagram_id: "x" }).eq("id", post!.id),
    "change when a Post was collected": supabase
      .from("collected_post")
      .update({ collected_at: "2020-01-01" })
      .eq("id", post!.id),
    "delete a Post": supabase.from("collected_post").delete().eq("id", post!.id),
    "create a City": supabase.from("city").insert({ slug: "x", name: "X", time_zone: "America/Fortaleza" }),
    "delete a City": supabase.from("city").delete().eq("id", city.id),
    "create a Category": supabase.from("category").insert({ name: "X" }),
    "see the heartbeats": supabase.from("heartbeat").select(),
    "rename an invite": supabase.from("member").update({ email: "x@exemplo.com" }).eq("email", email),
  };
  for (const [action, attempt] of Object.entries(refused)) expect((await attempt).error?.code, action).toBe(DENIED);

  const { error } = await supabase.from("event").update({ title: "Show novo" }).eq("id", id);
  expect(error).toBeNull();
});
