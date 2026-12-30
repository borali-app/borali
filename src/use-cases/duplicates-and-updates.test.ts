import { describe, expect, it } from "vitest";
import { createCity, createEvent } from "@/testing/test-agenda";
import { fakeImageStore, testFlyer } from "@/testing/fake-image-store";
import { fakeExtractor, extractedDraft } from "@/testing/fake-extractor";
import { signedInMember } from "@/testing/test-member";
import { fakeClock } from "@/testing/fake-clock";
import { testSupabase } from "@/testing/test-supabase";
import { getEvent } from "./get-event";
import { PermissionDenied } from "./create-event";
import { searchEventsByTitle, mergeSessions, suggestDuplicates } from "./similar-events";
import { extractDrafts } from "./extract-drafts";
import { registerPostByLink } from "./register-post";
import {
  approveAsUpdate,
  approveAsDuplicate,
  listPosts,
  listReviewQueue,
  DraftNotFound,
} from "./review";

const admin = testSupabase();
const clock = fakeClock("2026-12-13T15:00:00Z");

async function setUpCurator() {
  const city = await createCity(admin);
  const { supabase } = await signedInMember(admin, { cities: [city] });
  return { city, supabase, imageStore: fakeImageStore() };
}
type Curator = Awaited<ReturnType<typeof setUpCurator>>;

async function draftsFromPost({ city, supabase, imageStore }: Curator, fields: Record<string, unknown>[], profile = "agendanatal") {
  const link = `https://www.instagram.com/p/C${crypto.randomUUID().slice(0, 10)}/`;
  const post = await registerPostByLink({
    supabase,
    imageStore,
    input: { city: city.slug, link, profile, caption: "caption", images: [testFlyer] },
  });
  if (!("id" in post)) throw new Error("should register");
  const extractor = fakeExtractor({ drafts: fields.map(extractedDraft) });
  await extractDrafts({ supabase, imageStore, extractor, clock, postId: post.id });
  const queue = await listReviewQueue({ supabase, city: city.slug });
  return { link, ids: queue.slice(-fields.length).map(({ id }) => id) };
}

async function draftFrom(curator: Curator, fields: Record<string, unknown> = {}, profile?: string) {
  const { link, ids } = await draftsFromPost(curator, [fields], profile);
  return { link, id: ids[0] };
}

// 8 pm on 12/20 in Fortaleza.
const ON_THE_DAY = "2026-12-20T23:00:00Z";

describe("duplicate suggestions", () => {
  const suggested = async (curator: Curator, draftId: number) =>
    (await suggestDuplicates({ supabase: curator.supabase, draftId })).map(({ title }) => title);

  it("suggests only Events of the City with a Session on the same day, same Venue and similar title", async () => {
    const curator = await setUpCurator();
    const { city } = curator;
    const venue = "Largo da Rua Chile, Ribeira";
    await createEvent(admin, { city, title: "FORRO da Ribeira", sessions: [{ start: "2026-12-20T12:00:00Z", venue }] });
    await createEvent(admin, { city, title: "Noite de Jazz", sessions: [{ start: ON_THE_DAY, venue }] });
    await createEvent(admin, {
      city,
      title: "Forró na Ribeira em outro Local",
      sessions: [{ start: ON_THE_DAY, venue: "Teatro Riachuelo" }],
    });
    await createEvent(admin, {
      city,
      title: "Forró na Ribeira em outro dia",
      sessions: [{ start: "2026-12-21T23:00:00Z", venue }],
    });
    await createEvent(admin, {
      city: await createCity(admin),
      title: "Forró na Ribeira em outra Cidade",
      sessions: [{ start: ON_THE_DAY, venue }],
    });
    const { id } = await draftFrom(curator);

    expect(await suggestDuplicates({ supabase: curator.supabase, draftId: id })).toEqual([
      {
        id: expect.any(Number),
        title: "FORRO da Ribeira",
        status: "confirmed",
        isPublished: true,
        session: { start: new Date("2026-12-20T12:00:00Z"), venue },
      },
    ]);
  });

  it("compares the day in the City's time zone", async () => {
    const curator = await setUpCurator();
    const venue = "Largo da Rua Chile";
    // 10 pm on 12/20 in Fortaleza is already 12/21 in UTC; 10 pm on 12/19 is already 12/20.
    await createEvent(admin, { city: curator.city, title: "Forró tarde", sessions: [{ start: "2026-12-21T01:00:00Z", venue }] });
    await createEvent(admin, { city: curator.city, title: "Forró véspera", sessions: [{ start: "2026-12-20T01:00:00Z", venue }] });
    const { id } = await draftFrom(curator);

    expect(await suggested(curator, id)).toEqual(["Forró tarde"]);
  });

  it("accepts a Venue near a registered Venue with the Draft's name", async () => {
    const curator = await setUpCurator();
    const { city } = curator;
    const at = (name: string, latitude: number) => ({ name, municipality: "Natal", latitude, longitude: -35.2 });
    await createEvent(admin, {
      city,
      title: "Outra coisa",
      sessions: [{ start: "2026-12-01T23:00:00Z", venue: at("Largo da Rua Chile", -5.775) }],
    });
    await createEvent(admin, { city, title: "Forró perto", sessions: [{ start: ON_THE_DAY, venue: at("Galpão 29", -5.776) }] });
    await createEvent(admin, { city, title: "Forró longe", sessions: [{ start: ON_THE_DAY, venue: at("Arena", -5.83) }] });
    const { id } = await draftFrom(curator);

    expect(await suggested(curator, id)).toEqual(["Forró perto"]);
  });

  it("does not rule out by Venue when the Draft has none, and suggests nothing without a Session", async () => {
    const curator = await setUpCurator();
    await createEvent(admin, { city: curator.city, title: "Forró na Ribeira", sessions: [{ start: ON_THE_DAY, venue: "Qualquer" }] });
    const { id: withoutVenue } = await draftFrom(curator, { venue: null });
    expect(await suggested(curator, withoutVenue)).toEqual(["Forró na Ribeira"]);

    const { id: withoutDate } = await draftFrom(curator, { sessions: [] });
    expect(await suggested(curator, withoutDate)).toEqual([]);
  });

  it("finds by title an Event that moved to another day", async () => {
    const curator = await setUpCurator();
    const { city, supabase } = curator;
    await createEvent(admin, { city, title: "Forró 100% Potiguar", sessions: [{ start: "2026-12-28T23:00:00Z", venue: "Beco" }] });
    await createEvent(admin, { city, title: "Forró 1000 Potiguar", sessions: [{ start: ON_THE_DAY, venue: "Beco" }] });

    const searchResults = await searchEventsByTitle({ supabase, city: city.slug, text: "forró 100%" });
    expect(searchResults.map(({ title, session }) => [title, session?.venue])).toEqual([["Forró 100% Potiguar", "Beco"]]);
    expect(await searchEventsByTitle({ supabase, city: city.slug, text: " " })).toEqual([]);
  });
});

describe("approve as duplicate", () => {
  it("adds the source to the Event's credit, without changing the rest or creating another", async () => {
    const curator = await setUpCurator();
    const { city, supabase, imageStore } = curator;
    const { id: eventId } = await createEvent(admin, { city, title: "Forró original", sessions: [{ start: ON_THE_DAY }] });
    const before = await getEvent({ supabase: admin, city: city.slug, id: eventId });
    const first = await draftFrom(curator, {}, "agendanatal");
    const second = await draftFrom(curator, {}, "ribeiracultural");

    await approveAsDuplicate({ supabase, imageStore, id: first.id, eventId });
    await approveAsDuplicate({ supabase, imageStore, id: second.id, eventId });

    expect(await getEvent({ supabase: admin, city: city.slug, id: eventId })).toEqual({
      ...before,
      sources: [
        { profile: "agendanatal", link: first.link },
        { profile: "ribeiracultural", link: second.link },
      ],
    });
    const { count } = await admin.from("event").select("id", { count: "exact", head: true }).eq("city_id", city.id);
    expect(count).toBe(1);
    expect(await listReviewQueue({ supabase, city: city.slug })).toEqual([]);
    expect((await listPosts({ supabase, city: city.slug })).map(({ status }) => status)).toEqual(["processed", "processed"]);
    expect(imageStore.storedCount()).toBe(0);
    expect(imageStore.published).toEqual([]);
  });

  it("credits only once when two Drafts of the same Post are about the same Event", async () => {
    const curator = await setUpCurator();
    const { city, supabase, imageStore } = curator;
    const { id: eventId } = await createEvent(admin, { city, title: "Forró", sessions: [{ start: ON_THE_DAY }] });
    const { ids } = await draftsFromPost(curator, [{ title: "A" }, { title: "B" }]);

    for (const id of ids) await approveAsDuplicate({ supabase, imageStore, id, eventId });

    const event = await getEvent({ supabase: admin, city: city.slug, id: eventId });
    expect(event?.sources).toHaveLength(1);
  });

  it("denies an Event from another City and an already reviewed Draft", async () => {
    const curator = await setUpCurator();
    const { city, supabase, imageStore } = curator;
    const sessions = [{ start: ON_THE_DAY }];
    const ours = await createEvent(admin, { city, title: "Daqui", sessions });
    const foreign = await createEvent(admin, { city: await createCity(admin), title: "Alheio", sessions });
    const { id } = await draftFrom(curator);

    await expect(approveAsDuplicate({ supabase, imageStore, id, eventId: foreign.id })).rejects.toThrow(PermissionDenied);
    expect(await listReviewQueue({ supabase, city: city.slug })).toHaveLength(1);
    expect(imageStore.storedCount()).toBe(1);

    await approveAsDuplicate({ supabase, imageStore, id, eventId: ours.id });
    await expect(approveAsDuplicate({ supabase, imageStore, id, eventId: ours.id })).rejects.toThrow(DraftNotFound);
  });
});

describe("approve as Update", () => {
  async function publishedEvent(curator: Curator) {
    const { id } = await createEvent(admin, {
      city: curator.city,
      title: "Forró original",
      description: "Descrição original",
      sessions: [
        { start: "2026-12-19T23:00:00Z", venue: "Beco da Lama" },
        { start: ON_THE_DAY, venue: "Largo da Rua Chile" },
      ],
    });
    const fetchCurrent = async () => (await getEvent({ supabase: admin, city: curator.city.slug, id }))!;
    return { eventId: id, fetchCurrent, before: await fetchCurrent() };
  }

  it("cancels the Event without touching the rest, and credits the Post", async () => {
    const curator = await setUpCurator();
    const { eventId, fetchCurrent, before } = await publishedEvent(curator);
    const { id, link } = await draftFrom(curator);

    await approveAsUpdate({ ...curator, city: curator.city.slug, id, eventId, changes: { status: "cancelled" } });

    expect(await fetchCurrent()).toEqual({ ...before, status: "cancelled", sources: [{ profile: "agendanatal", link }] });
    expect(await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug })).toEqual([]);
    expect(curator.imageStore.published).toEqual([]);
    expect(curator.imageStore.storedCount()).toBe(0);
  });

  it("replaces the Sessions, keeping the record and the Venue of those that stay", async () => {
    const curator = await setUpCurator();
    const { eventId, fetchCurrent } = await publishedEvent(curator);
    const firstSessionId = async () =>
      (await admin.from("session").select("id").eq("event_id", eventId).order("starts_at").limit(1).single()).data!.id;
    const original = await firstSessionId();
    const { id } = await draftFrom(curator);

    await approveAsUpdate({
      ...curator,
      city: curator.city.slug,
      id,
      eventId,
      changes: { sessions: [{ start: "2026-12-19T20:00", end: "2026-12-19T23:00" }, { start: "2026-12-20T21:30" }] },
    });

    expect((await fetchCurrent()).sessions).toEqual([
      {
        start: new Date("2026-12-19T23:00:00Z"),
        end: new Date("2026-12-20T02:00:00Z"),
        allDay: false,
        overAt: new Date("2026-12-20T02:00:00Z"),
        venue: expect.objectContaining({ name: "Beco da Lama" }),
      },
      {
        start: new Date("2026-12-21T00:30:00Z"),
        end: null,
        allDay: false,
        overAt: new Date("2026-12-21T00:30:00Z"),
        venue: expect.objectContaining({ name: "Largo da Rua Chile" }),
      },
    ]);
    expect(await firstSessionId()).toBe(original);
  });

  it("applies every field, with the new flyer and null as not informed", async () => {
    const curator = await setUpCurator();
    const { eventId, fetchCurrent } = await publishedEvent(curator);
    await admin.from("event").update({ kids_area: true }).eq("id", eventId);
    const { id } = await draftFrom(curator);

    await approveAsUpdate({
      ...curator,
      city: curator.city.slug,
      id,
      eventId,
      changes: {
        title: "Forró novo",
        description: "",
        format: "Festa",
        categories: ["Dança", "Gastronomia"],
        venue: { type: "text", text: "Casa da Ribeira" },
        ageRating: "14",
        kidsArea: null,
        isFree: true,
        accessibility: ["Libras"],
        socials: ["@forro"],
        flyer: true,
      },
    });

    expect(await fetchCurrent()).toMatchObject({
      title: "Forró novo",
      description: "",
      status: "confirmed",
      imageUrl: `https://flyers.exemplo/${curator.imageStore.published[0]}`,
      format: "Festa",
      categories: ["Dança", "Gastronomia"],
      sessions: [{ venue: { name: "Casa da Ribeira" } }, { venue: { name: "Casa da Ribeira" } }],
      ageRating: "14",
      kidsArea: null,
      isFree: true,
      accessibility: ["Libras"],
      socials: ["@forro"],
    });
  });

  it("does not let the Curator update an Event from another City", async () => {
    const curator = await setUpCurator();
    const { eventId, fetchCurrent, before } = await publishedEvent(await setUpCurator());
    const { id } = await draftFrom(curator);

    await expect(
      approveAsUpdate({ ...curator, city: curator.city.slug, id, eventId, changes: { title: "Invadido" } }),
    ).rejects.toThrow(PermissionDenied);
    expect(await fetchCurrent()).toEqual(before);
    expect(await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug })).toHaveLength(1);
  });

  it("proposes the Draft's Sessions in place of those on the same day, without losing those on other days", () => {
    expect(
      mergeSessions(
        [
          { start: new Date("2026-12-19T23:00:00Z"), end: new Date("2026-12-20T02:00:00Z") },
          { start: new Date(ON_THE_DAY), end: null },
        ],
        [{ start: "2026-12-20T21:30", end: null }],
        "America/Fortaleza",
      ),
    ).toEqual([
      { start: "2026-12-19T20:00", end: "2026-12-19T23:00" },
      { start: "2026-12-20T21:30", end: null },
    ]);
  });
});
