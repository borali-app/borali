import { describe, expect, it } from "vitest";
import { createCity, createEvent as insertEvent } from "@/testing/test-agenda";
import { fakeClock } from "@/testing/fake-clock";
import { fakeImageStore } from "@/testing/fake-image-store";
import { anonymousSupabase, signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { wallTimeInZone } from "@/lib/time-zone";
import { createEvent } from "./create-event";
import { editEvent, listCuratedEvents } from "./curated-events";
import { EventNotFound } from "./event-not-found";
import { getAgenda } from "./get-agenda";
import { getCuratedEvent } from "./get-event";
import { changeRecurrence, generateRecurringSessions, InvalidRecurrence, type RecurrenceRule } from "./recurrence";

const admin = testSupabase();
const zone = "America/Fortaleza";
// The job looks at every City. In 2021 it leaves the later data of tests running in parallel alone.
const at = (day: string) => fakeClock(`${day}T12:00:00Z`);

/** An Event whose first Session is on Thursday, 2021-01-14, at 8 pm. */
async function setUp({ first = "2021-01-14" } = {}) {
  const city = await createCity(admin);
  const { supabase } = await signedInMember(admin, { cities: [city] });
  const { id } = await insertEvent(admin, {
    city,
    title: "Forró",
    sessions: [{ start: `${first}T23:00:00Z`, venue: "Ribeira" }],
  });
  const event = async () => (await getCuratedEvent({ supabase: admin, id }))!;
  const starts = async () => (await event()).sessions.map(({ start }) => wallTimeInZone(start, zone));
  return {
    city,
    supabase,
    id,
    event,
    starts,
    days: async () => (await starts()).map((start) => start.slice(0, 10)),
    set: (day: string, rule: Partial<RecurrenceRule> = {}) =>
      changeRecurrence({
        supabase,
        clock: at(day),
        id,
        changes: { rule: { frequency: "weekly", start: `${first}T20:00`, end: null, until: null, ...rule } },
      }),
    change: (day: string, changes: { paused: boolean } | { end: "today" }) =>
      changeRecurrence({ supabase, clock: at(day), id, changes }),
    recorded: async () =>
      (await admin.from("event_change").select("kind").eq("event_id", id)).data!.map(({ kind }) => kind),
  };
}

const runJob = (day: string) => generateRecurringSessions({ supabase: admin, clock: at(day) });

describe("Recurrence", () => {
  it.each([
    ["weekly", "2021-01-14", ["2021-01-14", "2021-01-21", "2021-01-28", "2021-02-04", "2021-02-11", "2021-02-18", "2021-02-25", "2021-03-04", "2021-03-11"], ["2021-03-18"]],
    ["biweekly", "2021-01-14", ["2021-01-14", "2021-01-28", "2021-02-11", "2021-02-25", "2021-03-11"], ["2021-03-25"]],
    ["monthly_weekday", "2021-01-14", ["2021-01-14", "2021-02-11", "2021-03-11"], ["2021-04-08"]],
    ["monthly_weekday", "2021-01-31", ["2021-01-31", "2021-02-28"], ["2021-03-28"]],
    ["monthly_day", "2021-01-14", ["2021-01-14", "2021-02-14", "2021-03-14"], ["2021-04-14"]],
    ["monthly_day", "2021-01-31", ["2021-01-31"], ["2021-03-31"]],
  ] as const)("%s from %s fills 60 days, and the job goes on without duplicating", async (frequency, first, now, later) => {
    const { set, days } = await setUp({ first });

    await set("2021-01-13", { frequency });
    expect(await days()).toEqual(now);

    await runJob("2021-01-13");
    expect(await days()).toEqual(now);

    // Two runs at once, as when the cron fires twice.
    const day = new Date(Date.parse(later[0]) - 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const runs = await Promise.all([runJob(day), runJob(day)]);
    expect(runs.map(({ failures }) => failures)).toEqual([0, 0]);
    expect(await days()).toEqual([...now, ...later]);
  });

  it("shows each date in the agenda, with the Event's Venue and times past midnight", async () => {
    const { set, city, event } = await setUp();
    await set("2021-01-13", { frequency: "monthly_day", end: "2021-01-15T01:00" });

    const agenda = await getAgenda({ supabase: admin, clock: at("2021-01-13"), city: city.slug });
    expect(agenda!.sessions.map(({ start, end, venue }) => [start.toISOString(), end!.toISOString(), venue.name])).toEqual([
      ["2021-01-14T23:00:00.000Z", "2021-01-15T04:00:00.000Z", "Ribeira"],
      ["2021-02-14T23:00:00.000Z", "2021-02-15T04:00:00.000Z", "Ribeira"],
      ["2021-03-14T23:00:00.000Z", "2021-03-15T04:00:00.000Z", "Ribeira"],
    ]);
    expect((await event()).recurrence).toEqual({
      frequency: "monthly_day",
      startDay: "2021-01-14",
      startTime: "20:00",
      endTime: "01:00",
      until: null,
      isPaused: false,
    });
  });

  it("does not bring back a date the Curator removed", async () => {
    const { set, id, supabase, days, starts } = await setUp();
    await set("2021-01-13", { until: "2021-02-04" });
    const kept = (await starts()).filter((start) => !start.startsWith("2021-01-21"));
    await editEvent({ supabase, imageStore: fakeImageStore(), id, changes: { sessions: kept.map((start) => ({ start })) } });

    await runJob("2021-01-14");
    // Changing only the end keeps it that way too.
    await set("2021-01-14", { until: "2021-02-11" });

    expect(await days()).toEqual(["2021-01-14", "2021-01-28", "2021-02-04", "2021-02-11"]);
  });

  it("pauses, taking the next dates away and keeping the past ones, and resumes", async () => {
    const { set, change, days, city, supabase, recorded } = await setUp();
    await set("2021-01-13", { until: "2021-02-11" });
    expect(await recorded()).toEqual([]);

    await change("2021-01-22", { paused: true });
    await runJob("2021-01-23");
    expect(await days()).toEqual(["2021-01-14", "2021-01-21"]);
    expect(await recorded()).toEqual(["sessions"]);
    const archive = await listCuratedEvents({ supabase, clock: at("2021-01-23"), city: city.slug, filter: "past" });
    expect(archive.events).toMatchObject([{ isPaused: true }]);

    await change("2021-01-30", { paused: false });
    expect(await days()).toEqual(["2021-01-14", "2021-01-21", "2021-02-04", "2021-02-11"]);
  });

  it("keeps an Event paused before its first date within reach, with its Venue", async () => {
    const { set, change, city, id, supabase, event, days } = await setUp();
    await set("2021-01-10", { until: "2021-01-21" });
    await change("2021-01-10", { paused: true });

    const search = await listCuratedEvents({ supabase, clock: at("2021-01-10"), city: city.slug, filter: { title: "Forró" } });
    expect(search.events).toMatchObject([{ id, session: null, isPaused: true }]);

    const venue = { type: "text" as const, text: "Beco da Lama" };
    await editEvent({ supabase, imageStore: fakeImageStore(), id, changes: { venue } });
    await change("2021-01-10", { paused: false });
    expect(await days()).toEqual(["2021-01-14", "2021-01-21"]);
    expect((await event()).sessions.map((session) => session.venue.name)).toEqual(["Beco da Lama", "Beco da Lama"]);
  });

  it("ends today, keeping tonight's Session, and ending again does not reopen it", async () => {
    const { set, change, days, event } = await setUp();
    await set("2021-01-13");

    await change("2021-01-21", { end: "today" });
    await runJob("2021-01-22");
    await change("2021-01-28", { end: "today" });

    expect(await days()).toEqual(["2021-01-14", "2021-01-21"]);
    expect((await event()).recurrence!.until).toBe("2021-01-21");
  });

  it("moves only the next dates when the rule changes, leaving separate Sessions alone", async () => {
    const { set, id, starts } = await setUp();
    await admin.from("session").insert({ event_id: id, starts_at: "2021-01-30T20:00:00Z", venue_text: "Praia" });
    await set("2021-01-13", { until: "2021-02-04" });

    await set("2021-01-22", { start: "2021-01-15T21:00", until: "2021-02-05" });

    expect(await starts()).toEqual([
      "2021-01-14T20:00",
      "2021-01-21T20:00",
      "2021-01-22T21:00",
      "2021-01-29T21:00",
      "2021-01-30T17:00",
      "2021-02-05T21:00",
    ]);
  });

  it("gives no new dates to a cancelled Event", async () => {
    const { set, id, days } = await setUp();
    await set("2021-01-13", { frequency: "monthly_day" });
    await admin.from("event").update({ status: "cancelled" }).eq("id", id);
    await runJob("2021-03-01");
    expect(await days()).toHaveLength(3);
  });

  it("is created together with the Event, from its first Session", async () => {
    const { supabase, city } = await setUp();
    const day = (days: number) => wallTimeInZone(new Date(Date.now() + days * 24 * 60 * 60 * 1000), zone).slice(0, 10);

    const { id } = await createEvent({
      supabase,
      imageStore: fakeImageStore(),
      input: {
        city: city.slug,
        title: "Samba",
        format: "Show",
        categories: ["Música"],
        venue: { type: "text", text: "Ribeira" },
        sessions: [{ start: `${day(5)}T20:00` }, { start: `${day(2)}T20:00`, end: `${day(2)}T23:00` }],
        recurrence: { frequency: "weekly", until: day(16) },
      },
    });

    const { sessions } = (await getCuratedEvent({ supabase, id }))!;
    expect(sessions.map(({ start }) => wallTimeInZone(start, zone).slice(0, 10))).toEqual([2, 5, 9, 16].map(day));
  });

  it("refuses an invalid rule", async () => {
    const { set, change } = await setUp();
    for (const invalid of [
      { start: "" },
      { start: "2021-02-31T99:00" },
      { end: "2021-01-14T19:00" },
      { end: "2021-01-16T20:00" },
      { until: "2021-01-13" },
      { until: "amanhã" },
    ]) {
      await expect(set("2021-01-13", invalid)).rejects.toThrow(InvalidRecurrence);
    }
    await expect(change("2021-01-13", { paused: true })).rejects.toThrow(InvalidRecurrence);
  });

  it("is denied outside the Curator's Cities", async () => {
    const { set, id, days } = await setUp();
    await set("2021-01-13", { until: "2021-01-21" });
    const other = await setUp();

    // Without a session, the database refuses the table itself.
    for (const [supabase, refusal] of [
      [other.supabase, expect.any(EventNotFound)],
      [anonymousSupabase(), expect.objectContaining({ code: "42501" })],
    ] as const) {
      await expect(
        changeRecurrence({ supabase, clock: at("2021-01-13"), id, changes: { paused: true } }),
      ).rejects.toEqual(refusal);
      const direct = await supabase.rpc("set_recurrence", { target_event: id, changes: { paused: true }, at: "2021-01-13" });
      expect(direct.error).not.toBeNull();
    }
    expect((await other.supabase.from("recurrence").select("event_id").eq("event_id", id)).data).toEqual([]);
    expect((await anonymousSupabase().from("recurrence").select("event_id")).error).not.toBeNull();
    expect(await days()).toEqual(["2021-01-14", "2021-01-21"]);
  });
});
