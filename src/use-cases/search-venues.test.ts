import { describe, expect, it, vi } from "vitest";
import { fakeVenueSearch } from "@/testing/fake-venue-search";
import { createCity } from "@/testing/test-agenda";
import { fakeImageStore } from "@/testing/fake-image-store";
import { signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { searchVenues, type FoundVenue } from "./search-venues";
import { createEvent } from "./create-event";

const admin = testSupabase();

const theater: FoundVenue = {
  googlePlaceId: "places/teatro-alberto-maranhao",
  name: "Teatro Alberto Maranhão",
  address: "Praça Augusto Severo, s/n, Ribeira, Natal - RN",
  municipality: "Natal",
  latitude: -5.7749,
  longitude: -35.2057,
};
const parnamirimTheater: FoundVenue = {
  googlePlaceId: "places/teatro-de-parnamirim",
  name: "Teatro de Parnamirim",
  address: "Av. Brigadeiro Everaldo Breves, Parnamirim - RN",
  municipality: "Parnamirim",
  latitude: -5.9152,
  longitude: -35.2629,
};
const search = fakeVenueSearch([theater, parnamirimTheater]);

const event = {
  title: "Espetáculo",
  format: "Show",
  categories: ["Teatro"],
  sessions: [{ start: "2026-12-12T20:00" }],
};

describe("searchVenues", () => {
  it("returns the map results when the City does not have the Venue yet", async () => {
    const city = await createCity(admin);
    const curator = await signedInMember(admin, { cities: [city] });

    const result = await searchVenues({ supabase: curator.supabase, search, city: city.slug, text: "teatro" });

    expect(result).toEqual({ saved: [], found: [theater, parnamirimTheater], mapFailed: false });
  });

  it("tells a failed map search from an empty one, still showing the saved Venues", async () => {
    const city = await createCity(admin);
    await admin.from("venue").insert({ city_id: city.id, name: "Teatro salvo", municipality: "Natal" });
    const curator = await signedInMember(admin, { cities: [city] });
    const refused = { search: () => Promise.reject(new Error("Google Places responded 403")) };
    const log = vi.spyOn(console, "error").mockImplementationOnce(() => {});

    const result = await searchVenues({ supabase: curator.supabase, search: refused, city: city.slug, text: "teatro" });

    expect(result).toMatchObject({ saved: [{ name: "Teatro salvo" }], found: [], mapFailed: true });
    expect(log).toHaveBeenCalledOnce();
  });

  it("reuses the map Venue used in an Event, keeping municipality, coordinates and Region", async () => {
    const city = await createCity(admin);
    await admin.from("region").insert([
      { city_id: city.id, name: "Zona Leste" },
      { city_id: city.id, name: "Parnamirim" },
    ]);
    const curator = await signedInMember(admin, { cities: [city] });

    for (const title of ["Primeiro", "Segundo"]) {
      await createEvent({
        supabase: curator.supabase, imageStore: fakeImageStore(),
        input: { ...event, title, city: city.slug, venue: { type: "found", venue: theater, region: "Zona Leste" } },
      });
    }

    const result = await searchVenues({ supabase: curator.supabase, search, city: city.slug, text: "teatro" });

    expect(result.saved).toEqual([
      {
        id: expect.any(Number),
        name: "Teatro Alberto Maranhão",
        address: "Praça Augusto Severo, s/n, Ribeira, Natal - RN",
        municipality: "Natal",
        region: "Zona Leste",
        latitude: -5.7749,
        longitude: -35.2057,
      },
    ]);
    expect(result.found).toEqual([parnamirimTheater]);
  });

  it("accepts one of the City's saved Venues for a new Event", async () => {
    const city = await createCity(admin);
    const curator = await signedInMember(admin, { cities: [city] });
    await createEvent({
      supabase: curator.supabase, imageStore: fakeImageStore(),
      input: { ...event, city: city.slug, venue: { type: "found", venue: parnamirimTheater, region: null } },
    });
    const parnamirim = { supabase: curator.supabase, search, city: city.slug, text: "parnamirim" };
    const [venue] = (await searchVenues(parnamirim)).saved;

    await createEvent({
      supabase: curator.supabase, imageStore: fakeImageStore(),
      input: { ...event, title: "Outro", city: city.slug, venue: { type: "saved", id: venue.id } },
    });

    const { saved } = await searchVenues(parnamirim);
    expect(saved).toHaveLength(1);
  });

  it("does not show Venues of Cities the Curator does not curate", async () => {
    const city = await createCity(admin);
    const other = await createCity(admin);
    const otherCityCurator = await signedInMember(admin, { cities: [other] });
    const curator = await signedInMember(admin, { cities: [city] });
    await createEvent({
      supabase: curator.supabase, imageStore: fakeImageStore(),
      input: { ...event, city: city.slug, venue: { type: "found", venue: theater, region: null } },
    });

    const result = await searchVenues({
      supabase: otherCityCurator.supabase,
      search,
      city: city.slug,
      text: "teatro",
    });

    expect(result.saved).toEqual([]);
  });
});
