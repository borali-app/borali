import { describe, expect, it, vi } from "vitest";
import { createCity, createEvent as insertEvent } from "@/testing/test-agenda";
import { fakeExtractor, extractedDraft } from "@/testing/fake-extractor";
import { fakeImageStore, testFlyer } from "@/testing/fake-image-store";
import { anonymousSupabase, signedInMember } from "@/testing/test-member";
import { fakeClock } from "@/testing/fake-clock";
import { testSupabase } from "@/testing/test-supabase";
import { createEvent, PermissionDenied, type EventInput } from "./create-event";
import { extractDrafts } from "./extract-drafts";
import { getEvent, upcomingSessions } from "./get-event";
import { registerPostByLink } from "./register-post";
import { approveAsUpdate, getDraft, listReviewQueue } from "./review";
import { getVenue, InvalidVenue, listVenues, updateVenue, VenueNotFound, type VenueInput } from "./venues";

const admin = testSupabase();

const fields = {
  isFree: false,
  priceMin: 20,
  priceMax: 50.5,
  coverCharge: 15,
  ticketUrl: "https://ingressos.exemplo/1",
  lineup: [
    { time: "20:00", name: "Dona Joana" },
    { time: null, name: "Encerramento" },
  ],
  parking: ["Pago no local" as const, "Na rua" as const],
  contact: "(84) 99999-0000",
};
const layoutImage = () => new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });

async function setUpCurator() {
  const city = await createCity(admin);
  const { supabase } = await signedInMember(admin, { cities: [city] });
  return { city, supabase, imageStore: fakeImageStore() };
}

const input = (city: string): EventInput => ({
  city,
  title: "Festival",
  format: "Festival",
  categories: ["Música"],
  venue: { type: "text", text: "Beco da Lama" },
  sessions: [{ start: "2026-12-20T20:00" }],
});

async function draftFrom(curator: Awaited<ReturnType<typeof setUpCurator>>, draft: Record<string, unknown> = {}) {
  const post = await registerPostByLink({
    ...curator,
    input: {
      city: curator.city.slug,
      link: `https://www.instagram.com/p/C${crypto.randomUUID().slice(0, 10)}/`,
      profile: "agendanatal",
      images: [testFlyer],
    },
  });
  if (!("id" in post)) throw new Error("should register");
  await extractDrafts({
    ...curator,
    extractor: fakeExtractor({ drafts: [extractedDraft(draft)] }),
    clock: fakeClock("2026-12-13T15:00:00Z"),
    postId: post.id,
  });
  const [{ id }] = await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug });
  return id;
}

describe("Event page fields", () => {
  it("publishes every field, with the layout image in public storage", async () => {
    const curator = await setUpCurator();
    const city = curator.city.slug;

    const { id } = await createEvent({ ...curator, input: { ...input(city), ...fields, layoutImage: layoutImage() } });

    expect(await getEvent({ supabase: admin, city, id })).toMatchObject({
      ...fields,
      layoutImageUrl: `https://flyers.exemplo/${curator.imageStore.published[0]}`,
    });
  });

  it("denies who cannot curate the City before the layout image reaches the public storage", async () => {
    const curator = await setUpCurator();
    const other = await createCity(admin);
    const publishImage = vi.fn(curator.imageStore.publishImage);
    const imageStore = { ...curator.imageStore, publishImage };

    // Without a session, the database refuses the table itself.
    for (const [supabase, city, refusal] of [
      [curator.supabase, other, expect.any(PermissionDenied)],
      [anonymousSupabase(), curator.city, expect.objectContaining({ code: "42501" })],
    ] as const) {
      await expect(
        createEvent({ supabase, imageStore, input: { ...input(city.slug), layoutImage: layoutImage() } }),
      ).rejects.toEqual(refusal);
    }
    expect(publishImage).not.toHaveBeenCalled();
  });

  it("does not keep the layout image of an Event that was not saved", async () => {
    const curator = await setUpCurator();
    const invalid = { ...input(curator.city.slug), ticketUrl: "javascript:alert(1)", layoutImage: layoutImage() };

    await expect(createEvent({ ...curator, input: invalid })).rejects.toMatchObject({ code: "23514" });
    expect(curator.imageStore.published).toEqual([]);
  });

  it("applies the fields as an Update and clears them, dropping the price when it becomes free", async () => {
    const curator = await setUpCurator();
    const city = curator.city.slug;
    const { id: eventId } = await createEvent({
      ...curator,
      input: { ...input(city), ...fields, layoutImage: layoutImage() },
    });
    const current = () => getEvent({ supabase: admin, city, id: eventId });

    await approveAsUpdate({
      ...curator,
      city,
      eventId,
      id: await draftFrom(curator),
      changes: { coverCharge: null, lineup: [{ time: "19:00", name: "Trio" }], parking: null },
    });
    expect(await current()).toMatchObject({
      ...fields,
      coverCharge: null,
      lineup: [{ time: "19:00", name: "Trio" }],
      parking: null,
      layoutImageUrl: expect.any(String),
    });

    await approveAsUpdate({
      ...curator,
      city,
      eventId,
      id: await draftFrom(curator),
      changes: { isFree: true, ticketUrl: null, lineup: null, contact: null, layoutImage: null },
    });
    expect(await current()).toMatchObject({
      isFree: true,
      priceMin: null,
      priceMax: null,
      ticketUrl: null,
      lineup: null,
      contact: null,
      layoutImageUrl: null,
    });
  });

  it("extracts the fields to the Draft, settling what does not add up", async () => {
    const curator = await setUpCurator();
    const id = await draftFrom(curator, {
      ...fields,
      isFree: null,
      priceMin: 50,
      priceMax: 20,
      ticketUrl: "link na bio",
      parking: [],
    });

    expect(await getDraft({ ...curator, id })).toMatchObject({
      ...fields,
      isFree: false,
      priceMin: 20,
      priceMax: 50,
      ticketUrl: null,
      parking: null,
    });
  });

  it("is a Past Event once no Session is left, and keeps its page", async () => {
    const city = await createCity(admin);
    const { id } = await insertEvent(admin, {
      city,
      title: "Mostra",
      sessions: [
        { start: "2026-12-10T20:00:00Z", end: "2026-12-10T23:00:00Z", venue: "Ribeira" },
        { start: "2026-12-12T20:00:00Z", venue: "Ribeira" },
      ],
    });
    const event = (await getEvent({ supabase: admin, city: city.slug, id }))!;
    const starts = (now: string) => upcomingSessions(event, new Date(now)).map(({ start }) => start.toISOString());

    expect(starts("2026-12-10T22:00:00Z")).toHaveLength(2);
    expect(starts("2026-12-11T00:00:00Z")).toEqual(["2026-12-12T20:00:00.000Z"]);
    expect(starts("2026-12-12T20:01:00Z")).toEqual([]);
  });
});

const venueInput = (fields: Partial<VenueInput> = {}): VenueInput => ({
  name: "Teatro",
  address: null,
  municipality: "Natal",
  latitude: null,
  longitude: null,
  region: null,
  accessibility: null,
  ...fields,
});

describe("Venue", () => {
  it("is corrected for all its Events, and Google's record goes away when it moves", async () => {
    const { city, supabase } = await setUpCurator();
    await admin.from("region").insert({ city_id: city.id, name: "Zona Leste" });
    const { data: venue } = await admin
      .from("venue")
      .insert({ city_id: city.id, name: "Teatro", municipality: "Natal", latitude: -5, longitude: -35, google_place_id: "g1" })
      .select("id")
      .single();
    const id = venue!.id;
    const google = async () => (await admin.from("venue").select("google_place_id").eq("id", id).single()).data;
    const renamed = venueInput({ name: " Teatro Novo ", address: "Rua A, 1", latitude: -5, longitude: -35, region: "Zona Leste" });

    expect(await updateVenue({ supabase, id, input: renamed })).toEqual({ city: city.slug });
    expect(await getVenue({ supabase, id })).toEqual({ ...renamed, id, name: "Teatro Novo", city: city.slug });
    expect(await google()).toEqual({ google_place_id: "g1" });

    await updateVenue({ supabase, id, input: { ...renamed, latitude: -5.5 } });
    expect(await google()).toEqual({ google_place_id: null });

    for (const invalid of [
      { name: " " },
      { municipality: "" },
      { latitude: null },
      { latitude: NaN },
      { longitude: 200 },
      { region: "Região de outra Cidade" },
    ]) {
      await expect(updateVenue({ supabase, id, input: { ...renamed, ...invalid } })).rejects.toThrow(InvalidVenue);
    }
  });


  it("has its accessibility edited once and held for all its Events", async () => {
    const { city, supabase } = await setUpCurator();
    const { data: venue } = await admin
      .from("venue")
      .insert({ city_id: city.id, name: "Teatro", municipality: "Natal" })
      .select("id")
      .single();
    const ids = [];
    for (const title of ["A", "B"]) {
      const event = { ...input(city.slug), title, venue: { type: "saved" as const, id: venue!.id } };
      ids.push((await createEvent({ supabase, imageStore: fakeImageStore(), input: event })).id);
    }

    await updateVenue({ supabase, id: venue!.id, input: venueInput({ accessibility: ["Elevador", "Piso tátil"] }) });

    expect(await listVenues({ supabase, city: city.slug })).toEqual([
      expect.objectContaining({ name: "Teatro", accessibility: ["Elevador", "Piso tátil"] }),
    ]);
    for (const id of ids) {
      const event = await getEvent({ supabase: admin, city: city.slug, id });
      expect(event!.sessions[0].venue.accessibility).toEqual(["Elevador", "Piso tátil"]);
    }
  });

  it("is out of reach for the Curator of another City", async () => {
    const { city } = await setUpCurator();
    const other = await setUpCurator();
    const { data: venue } = await admin
      .from("venue")
      .insert({ city_id: city.id, name: "Teatro", municipality: "Natal" })
      .select("id")
      .single();

    await expect(
      updateVenue({ supabase: other.supabase, id: venue!.id, input: venueInput({ accessibility: ["Elevador"] }) }),
    ).rejects.toThrow(VenueNotFound);
    expect(await getVenue({ supabase: other.supabase, id: venue!.id })).toBeNull();
    expect((await getVenue({ supabase: admin, id: venue!.id }))!.accessibility).toBeNull();
  });
});
