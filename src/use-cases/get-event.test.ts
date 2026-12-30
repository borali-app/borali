import { describe, expect, it } from "vitest";
import { createCity, createEvent } from "@/testing/test-agenda";
import { testSupabase } from "@/testing/test-supabase";
import { getEvent } from "./get-event";

const supabase = testSupabase();

const noDetails = { latitude: null, longitude: null, googlePlaceId: null, accessibility: null };

describe("getEvent", () => {
  it("returns the Event with all its Sessions in order, including those that are over", async () => {
    const city = await createCity(supabase);
    const { id } = await createEvent(supabase, {
      city,
      title: "Festival de inverno",
      description: "Três noites de música.",
      imageUrl: "https://exemplo.com/flyer.jpg",
      format: "Festival",
      categories: ["Música", "Dança"],
      status: "cancelled",
      sessions: [
        {
          start: "2026-12-12T22:00:00Z",
          venue: { name: "Arena das Dunas", municipality: "Natal", address: "Av. Prudente de Morais, 5121" },
        },
        { start: "2026-11-12T22:00:00Z", end: "2026-11-13T03:00:00Z", venue: "Ribeira" },
      ],
    });

    const event = await getEvent({ supabase, city: city.slug, id });

    expect(event).toEqual({
      id,
      isPublished: true,
      recurrence: null,
      producers: [],
      title: "Festival de inverno",
      description: "Três noites de música.",
      imageUrl: "https://exemplo.com/flyer.jpg",
      status: "cancelled",
      format: "Festival",
      categories: ["Dança", "Música"],
      city: { slug: city.slug, name: "Cidade de teste", timeZone: "America/Fortaleza" },
      sessions: [
        {
          start: new Date("2026-11-12T22:00:00Z"),
          end: new Date("2026-11-13T03:00:00Z"),
          allDay: false,
          overAt: new Date("2026-11-13T03:00:00Z"),
          venue: { ...noDetails, id: null, name: "Ribeira", municipality: null, address: null },
        },
        {
          start: new Date("2026-12-12T22:00:00Z"),
          end: null,
          allDay: false,
          overAt: new Date("2026-12-12T22:00:00Z"),
          venue: {
            ...noDetails,
            id: expect.any(Number),
            name: "Arena das Dunas",
            municipality: "Natal",
            address: "Av. Prudente de Morais, 5121",
          },
        },
      ],
      ageRating: null,
      kidsArea: null,
      isFree: null,
      priceMin: null,
      priceMax: null,
      coverCharge: null,
      ticketUrl: null,
      lineup: null,
      parking: null,
      contact: null,
      layoutImageUrl: null,
      accessibility: null,
      socials: null,
      sources: [],
      submittedBy: [],
    });
  });

  it("finds neither an Event from another City nor one that does not exist", async () => {
    const city = await createCity(supabase);
    const otherCity = await createCity(supabase);
    const { id } = await createEvent(supabase, {
      city: otherCity,
      title: "Evento de outra cidade",
      sessions: [{ start: "2026-12-12T22:00:00Z", venue: "Algum lugar" }],
    });

    expect(await getEvent({ supabase, city: city.slug, id })).toBeNull();
    expect(await getEvent({ supabase, city: otherCity.slug, id: 0 })).toBeNull();
  });
});
