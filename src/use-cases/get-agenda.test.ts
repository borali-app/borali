import { describe, expect, it } from "vitest";
import { createCity, createEvent } from "@/testing/test-agenda";
import { fakeClock } from "@/testing/fake-clock";
import { testSupabase } from "@/testing/test-supabase";
import { getAgenda } from "./get-agenda";

const supabase = testSupabase();
const now = fakeClock("2026-12-10T12:00:00Z");

describe("getAgenda", () => {
  it("lists the City's upcoming Sessions in chronological order", async () => {
    const city = await createCity(supabase);
    await createEvent(supabase, {
      city,
      title: "Feira de artesanato",
      format: "Feira",
      categories: ["Artesanato", "Gastronomia"],
      sessions: [
        { start: "2026-12-13T12:00:00Z", venue: { name: "Praça André de Albuquerque", municipality: "Natal" } },
        { start: "2026-12-11T12:00:00Z", venue: { name: "Praça André de Albuquerque", municipality: "Natal" } },
      ],
    });
    await createEvent(supabase, {
      city,
      title: "Show no Beco da Lama",
      status: "postponed",
      sessions: [{ start: "2026-12-12T23:00:00Z", end: "2026-12-13T02:00:00Z", venue: "Beco da Lama" }],
    });

    const agenda = await getAgenda({ supabase, clock: now, city: city.slug });

    expect(agenda?.sessions.map((session) => [session.event.title, session.start])).toEqual([
      ["Feira de artesanato", new Date("2026-12-11T12:00:00Z")],
      ["Show no Beco da Lama", new Date("2026-12-12T23:00:00Z")],
      ["Feira de artesanato", new Date("2026-12-13T12:00:00Z")],
    ]);
    expect(agenda?.sessions[0]).toMatchObject({
      venue: { name: "Praça André de Albuquerque", municipality: "Natal" },
      event: { status: "confirmed", format: "Feira", categories: ["Artesanato", "Gastronomia"] },
    });
    expect(agenda?.sessions[1]).toMatchObject({
      end: new Date("2026-12-13T02:00:00Z"),
      venue: { name: "Beco da Lama", municipality: null },
      event: { status: "postponed", format: "Show", categories: ["Música"] },
    });
  });

  it("leaves out Past Events and Sessions that are over", async () => {
    const city = await createCity(supabase);
    await createEvent(supabase, {
      city,
      title: "Sarau de ontem",
      sessions: [{ start: "2026-12-09T22:00:00Z", venue: "Casa da Ribeira" }],
    });
    await createEvent(supabase, {
      city,
      title: "Exposição em cartaz",
      format: "Exposição",
      sessions: [
        { start: "2026-12-01T12:00:00Z", end: "2026-12-01T20:00:00Z", venue: "Pinacoteca" },
        { start: "2026-12-10T11:00:00Z", end: "2026-12-10T20:00:00Z", venue: "Pinacoteca" },
        { start: "2026-12-11T11:00:00Z", end: "2026-12-11T20:00:00Z", venue: "Pinacoteca" },
      ],
    });
    await createEvent(supabase, {
      city,
      title: "Show que começou há pouco",
      sessions: [{ start: "2026-12-10T11:30:00Z", venue: "Beco da Lama" }],
    });

    const agenda = await getAgenda({ supabase, clock: now, city: city.slug });

    expect(agenda?.sessions.map((session) => [session.event.title, session.start])).toEqual([
      ["Exposição em cartaz", new Date("2026-12-10T11:00:00Z")],
      ["Exposição em cartaz", new Date("2026-12-11T11:00:00Z")],
    ]);
  });

  it("shows only the Events of the requested City", async () => {
    const city = await createCity(supabase);
    const otherCity = await createCity(supabase);
    await createEvent(supabase, {
      city,
      title: "Teatro na cidade",
      sessions: [{ start: "2026-12-11T22:00:00Z", venue: "Teatro Alberto Maranhão" }],
    });
    await createEvent(supabase, {
      city: otherCity,
      title: "Teatro em outra cidade",
      sessions: [{ start: "2026-12-11T22:00:00Z", venue: "Outro teatro" }],
    });

    const agenda = await getAgenda({ supabase, clock: now, city: city.slug });

    expect(agenda?.city).toEqual({ slug: city.slug, name: "Cidade de teste", timeZone: "America/Fortaleza" });
    expect(agenda?.sessions.map((session) => session.event.title)).toEqual(["Teatro na cidade"]);
  });

  it("does not find a City that does not exist", async () => {
    expect(await getAgenda({ supabase, clock: now, city: "atlantida" })).toBeNull();
  });

  it("starts with Natal registered", async () => {
    const agenda = await getAgenda({ supabase, clock: now, city: "natal" });

    expect(agenda?.city).toEqual({ slug: "natal", name: "Natal", timeZone: "America/Fortaleza" });
  });
});
