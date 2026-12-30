import { describe, expect, it } from "vitest";
import { fakeClock } from "@/testing/fake-clock";
import { createCity, createEvent } from "@/testing/test-agenda";
import { signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { listCuratedEvents } from "./curated-events";
import { getAgenda } from "./get-agenda";
import { getEvent, upcomingSessions } from "./get-event";
import { getSavedEvents } from "./saved-events";

const supabase = testSupabase();

/** Where the Event shows up at this instant. */
async function look(city: { id: number; slug: string }, id: number, instant: string) {
  const clock = fakeClock(instant);
  const { supabase: curator } = await signedInMember(supabase, { cities: [city] });
  const [agenda, today, event, [saved], past] = await Promise.all([
    getAgenda({ supabase, clock, city: city.slug }),
    getAgenda({ supabase, clock, city: city.slug, filters: { when: "today" } }),
    getEvent({ supabase, city: city.slug, id }),
    getSavedEvents({ supabase, clock, ids: [id] }),
    listCuratedEvents({ supabase: curator, clock, city: city.slug, filter: "past" }),
  ]);
  return {
    agenda: agenda!.sessions.length,
    today: today!.sessions.length,
    page: upcomingSessions(event!, clock.now()).length,
    saved: saved.hasNext,
    archived: past.events.length,
  };
}

const showing = { agenda: 1, today: 1, page: 1, saved: true, archived: 0 };
const over = { agenda: 0, today: 0, page: 0, saved: false, archived: 1 };

describe("Sessions without a time", () => {
  it("last until the end of their day in the City", async () => {
    const city = await createCity(supabase);
    // 0:00 in Fortaleza.
    const { id } = await createEvent(supabase, { city, title: "Show", sessions: [{ start: "2026-12-30T03:00:00Z", venue: "X" }] });

    expect((await getEvent({ supabase, city: city.slug, id }))!.sessions[0]).toMatchObject({ allDay: true });
    expect(await look(city, id, "2026-12-30T11:41:00Z")).toEqual(showing);
    expect(await look(city, id, "2026-12-31T02:59:00Z")).toEqual(showing);
    expect(await look(city, id, "2026-12-31T03:01:00Z")).toEqual(over);
  });

  it("go through the last day when they have only dates", async () => {
    const city = await createCity(supabase);
    const { id } = await createEvent(supabase, {
      city,
      title: "Exposição",
      sessions: [{ start: "2026-12-26T03:00:00Z", end: "2026-12-30T03:00:00Z", venue: "X" }],
    });

    expect(await look(city, id, "2026-12-30T18:00:00Z")).toEqual(showing);
    expect(await look(city, id, "2026-12-31T03:01:00Z")).toEqual(over);
  });

  it("are not those with an end time, nor those given a time later", async () => {
    const city = await createCity(supabase);
    const { id } = await createEvent(supabase, {
      city,
      title: "Virada",
      sessions: [{ start: "2026-12-30T03:00:00Z", end: "2026-12-30T07:00:00Z", venue: "X" }],
    });
    expect(await look(city, id, "2026-12-30T07:01:00Z")).toEqual(over);

    await supabase.from("session").update({ starts_at: "2026-12-30T23:00:00Z", ends_at: null }).eq("event_id", id);

    expect(await look(city, id, "2026-12-30T22:59:00Z")).toEqual(showing);
    expect(await look(city, id, "2026-12-30T23:01:00Z")).toEqual(over);
  });
});
