import { describe, expect, it } from "vitest";
import { createCity } from "@/testing/test-agenda";
import { fakeImageStore } from "@/testing/fake-image-store";
import { signedInMember } from "@/testing/test-member";
import { fakeClock } from "@/testing/fake-clock";
import { testSupabase } from "@/testing/test-supabase";
import { getAgenda } from "./get-agenda";
import { createEvent, PermissionDenied } from "./create-event";

const admin = testSupabase();
const now = fakeClock("2026-12-10T12:00:00Z");

describe("createEvent", () => {
  it("publishes the Event created by the Curator in the City's agenda, with times in the City's time zone", async () => {
    const city = await createCity(admin);
    const curator = await signedInMember(admin, { cities: [city] });

    const { id } = await createEvent({
      supabase: curator.supabase, imageStore: fakeImageStore(),
      input: {
        city: city.slug,
        title: "Forró na Ribeira",
        description: "Trios pé de serra.",
        format: "Show",
        categories: ["Música", "Dança"],
        venue: { type: "text", text: "Largo da Rua Chile" },
        isFree: true,
        sessions: [{ start: "2026-12-12T20:00", end: "2026-12-12T23:30" }, { start: "2026-12-13T20:00" }],
      },
    });

    const agenda = await getAgenda({ supabase: admin, clock: now, city: city.slug });
    const event = {
      id,
      title: "Forró na Ribeira",
      status: "confirmed",
      format: "Show",
      categories: ["Dança", "Música"],
      isFree: true,
      priceMin: null,
      priceMax: null,
    };
    expect(agenda?.sessions).toEqual([
      {
        isToday: false,
        start: new Date("2026-12-12T23:00:00Z"),
        end: new Date("2026-12-13T02:30:00Z"),
        allDay: false,
        venue: { name: "Largo da Rua Chile", municipality: null },
        event,
      },
      {
        isToday: false,
        start: new Date("2026-12-13T23:00:00Z"),
        end: null,
        allDay: false,
        venue: { name: "Largo da Rua Chile", municipality: null },
        event,
      },
    ]);
  });

  it("denies the Curator of another City, leaving nothing in the agenda", async () => {
    const city = await createCity(admin);
    const other = await createCity(admin);
    const curator = await signedInMember(admin, { cities: [other] });

    await expect(
      createEvent({ supabase: curator.supabase, imageStore: fakeImageStore(), input: { ...minimalData, city: city.slug } }),
    ).rejects.toThrow(PermissionDenied);

    const agenda = await getAgenda({ supabase: admin, clock: now, city: city.slug });
    expect(agenda?.sessions).toEqual([]);
  });

  it("lets the Admin create an Event in any City", async () => {
    const city = await createCity(admin);
    const person = await signedInMember(admin, { role: "admin" });

    await createEvent({ supabase: person.supabase, imageStore: fakeImageStore(), input: { ...minimalData, city: city.slug } });

    const agenda = await getAgenda({ supabase: admin, clock: now, city: city.slug });
    expect(agenda?.sessions.map((session) => session.event.title)).toEqual(["Sarau"]);
  });
});

const minimalData = {
  title: "Sarau",
  format: "Sarau",
  categories: ["Literatura"],
  venue: { type: "text" as const, text: "Beco da Lama" },
  sessions: [{ start: "2026-12-12T19:00" }],
};
