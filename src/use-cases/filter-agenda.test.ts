import { beforeAll, describe, expect, it } from "vitest";
import { createCity, createEvent } from "@/testing/test-agenda";
import { fakeClock } from "@/testing/fake-clock";
import { testSupabase } from "@/testing/test-supabase";
import { getAgenda, listFilterOptions, type AgendaFilters } from "./get-agenda";

const supabase = testSupabase();
// Thursday, 9 am in Natal (UTC-3).
const thursday = "2026-12-10T12:00:00Z";

const titles = async (city: string, filters: AgendaFilters, now = thursday) => {
  const agenda = await getAgenda({ supabase, clock: fakeClock(now), city, filters });
  return agenda!.sessions.map((session) => session.event.title);
};

describe("getAgenda by date", () => {
  let city: { id: number; slug: string };

  beforeAll(async () => {
    city = await createCity(supabase);
    const session = (title: string, start: string, end?: string) =>
      createEvent(supabase, { city, title, sessions: [{ start, end, venue: "Beco da Lama" }] });
    await session("Quinta 23h30", "2026-12-11T02:30:00Z", "2026-12-11T05:00:00Z");
    await session("Sexta 0h", "2026-12-11T03:00:00Z");
    await session("Sexta 17h", "2026-12-11T20:00:00Z");
    await session("Sexta 18h", "2026-12-11T21:00:00Z");
    await session("Domingo 23h", "2026-12-14T02:00:00Z");
    await session("Segunda 0h", "2026-12-14T03:00:00Z");
    await session("Exposição", "2026-12-09T12:00:00Z", "2026-12-12T20:00:00Z");
  });

  it("filters today in the City's time zone, with what is still going on", async () => {
    expect(await titles(city.slug, { when: "today" })).toEqual(["Exposição", "Quinta 23h30"]);
  });

  it("filters a specific day, without the show that ended in the small hours", async () => {
    expect(await titles(city.slug, { when: "2026-12-11" })).toEqual([
      "Exposição",
      "Sexta 0h",
      "Sexta 17h",
      "Sexta 18h",
    ]);
  });

  it("filters the weekend from Friday to Sunday, without the show that ended in the small hours of Friday", async () => {
    expect(await titles(city.slug, { when: "weekend" })).toEqual([
      "Exposição",
      "Sexta 0h",
      "Sexta 17h",
      "Sexta 18h",
      "Domingo 23h",
    ]);
  });

  it("keeps the current weekend on Sunday, even when it is already Monday in UTC", async () => {
    expect(await titles(city.slug, { when: "weekend" }, "2026-12-14T01:00:00Z")).toEqual(["Domingo 23h"]);
  });

  it("marks today's Sessions", async () => {
    const agenda = await getAgenda({ supabase, clock: fakeClock(thursday), city: city.slug });

    const today = agenda!.sessions.filter((session) => session.isToday).map((session) => session.event.title);
    expect(today).toEqual(["Exposição", "Quinta 23h30"]);
  });
});

describe("getAgenda by Event and Venue", () => {
  let city: { id: number; slug: string };

  beforeAll(async () => {
    city = await createCity(supabase);
    const start = (hour: number) => `2026-12-11T${hour}:00:00Z`;
    await createEvent(supabase, {
      city,
      title: "Completo",
      categories: ["Dança", "Música"],
      isFree: true,
      kidsArea: true,
      ageRating: "L",
      accessibility: ["Libras", "Audiodescrição"],
      sessions: [
        {
          start: start(12),
          venue: { name: "Teatro", municipality: "Natal", region: "Zona Leste", accessibility: ["Elevador", "Piso tátil"] },
        },
      ],
    });
    await createEvent(supabase, {
      city,
      title: "Pago",
      categories: ["Teatro"],
      isFree: false,
      kidsArea: false,
      ageRating: "14",
      accessibility: ["Libras"],
      sessions: [{ start: start(13), venue: { name: "Arena", municipality: "Natal", region: "Zona Sul" } }],
    });
    await createEvent(supabase, {
      city,
      title: "Não informado",
      categories: ["Música"],
      sessions: [{ start: start(14), venue: "Beco da Lama" }],
    });
  });

  it.each<[string, AgendaFilters, string[]]>([
    ["no filter", {}, ["Completo", "Pago", "Não informado"]],
    ["a Category", { categories: ["Música"] }, ["Completo", "Não informado"]],
    ["any of the Categories, without repeating", { categories: ["Dança", "Música", "Teatro"] }, ["Completo", "Pago", "Não informado"]],
    ["free", { isFree: true }, ["Completo"]],
    ["paid", { isFree: false }, ["Pago"]],
    ["a Region", { regions: ["Zona Leste"] }, ["Completo"]],
    ["any of the Regions", { regions: ["Zona Leste", "Zona Sul"] }, ["Completo", "Pago"]],
    ["age rating below the Event's", { ageRating: "12" }, ["Completo"]],
    ["age rating equal to the Event's", { ageRating: "14" }, ["Completo", "Pago"]],
    ["kids area", { kidsArea: true }, ["Completo"]],
    ["Event Accessibility", { accessibility: ["Libras"] }, ["Completo", "Pago"]],
    ["all the Event features", { accessibility: ["Libras", "Audiodescrição"] }, ["Completo"]],
    ["Venue Accessibility", { accessibility: ["Elevador"] }, ["Completo"]],
    ["Event and Venue Accessibility", { accessibility: ["Libras", "Elevador"] }, ["Completo"]],
    ["accessibility nobody has", { accessibility: ["Libras", "Vagas PCD"] }, []],
    ["a Category and paid", { categories: ["Música"], isFree: false }, []],
    ["a Region and Event Accessibility", { regions: ["Zona Sul"], accessibility: ["Libras"] }, ["Pago"]],
    [
      "every filter",
      {
        when: "2026-12-11",
        categories: ["Dança"],
        isFree: true,
        regions: ["Zona Leste"],
        ageRating: "L",
        kidsArea: true,
        accessibility: ["Libras", "Elevador"],
      },
      ["Completo"],
    ],
    ["every other filter on another day", { when: "today", categories: ["Dança"], isFree: true }, []],
  ])("filters by %s", async (_, filters, expected) => {
    expect(await titles(city.slug, filters)).toEqual(expected);
  });

  it("still shows all the Categories of an Event found by one of them", async () => {
    const agenda = await getAgenda({
      supabase,
      clock: fakeClock(thursday),
      city: city.slug,
      filters: { categories: ["Dança"] },
    });

    expect(agenda!.sessions[0].event).toMatchObject({ categories: ["Dança", "Música"], isFree: true });
  });

  it("offers the Categories and only the City's Regions", async () => {
    const options = await listFilterOptions({ supabase, city: city.slug });

    expect(options.regions).toEqual(["Zona Leste", "Zona Sul"]);
    expect(options.categories).toContain("Música");
  });
});
