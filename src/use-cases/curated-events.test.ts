import { describe, expect, it } from "vitest";
import { createCity, createEvent } from "@/testing/test-agenda";
import { fakeClock } from "@/testing/fake-clock";
import { fakeImageStore, testFlyer } from "@/testing/fake-image-store";
import { fakeExtractor, extractedDraft } from "@/testing/fake-extractor";
import { anonymousSupabase, signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { editEvent, listCuratedEvents, setEventPublished } from "./curated-events";
import { EventNotFound } from "./event-not-found";
import { extractDrafts } from "./extract-drafts";
import { getAgenda } from "./get-agenda";
import { getCuratedEvent, getEvent } from "./get-event";
import { registerPostByLink } from "./register-post";
import { removeUnusedImages } from "./past-events";
import { approveAsUpdate, listReviewQueue } from "./review";

const admin = testSupabase();
// In the far future: the image cleanup, tested in parallel, looks at every City.
const clock = fakeClock("2031-03-20T12:00:00Z");

const eventOver = async (city: { id: number; slug: string }, title: string, fields: object = {}) =>
  createEvent(admin, { city, title, sessions: [{ start: "2031-03-10T20:00:00Z", venue: "Ribeira" }], ...fields });

async function setUp() {
  const city = await createCity(admin);
  const { supabase } = await signedInMember(admin, { cities: [city] });
  const imageStore = fakeImageStore();
  const { id } = await createEvent(admin, {
    city,
    title: "Show",
    description: "Original",
    sessions: [
      { start: "2031-03-25T23:00:00Z", venue: "Ribeira" },
      { start: "2031-03-26T23:00:00Z", venue: "Ribeira" },
    ],
  });
  const changes = async () => {
    const { data } = await admin.from("event_change").select("kind, old_value, new_value").eq("event_id", id).order("id");
    return data!;
  };
  const current = async () => (await getCuratedEvent({ supabase: admin, id }))!;
  return { city, supabase, imageStore, id, changes, current };
}

describe("listCuratedEvents", () => {
  it("archives only the City's Events with no Session left", async () => {
    const city = await createCity(admin);
    await eventOver(await createCity(admin), "Outra cidade");
    await eventOver(city, "Encerrado", {
      sessions: [
        { start: "2031-03-01T20:00:00Z", venue: "Ribeira" },
        { start: "2031-03-19T20:00:00Z", end: "2031-03-20T11:00:00Z", venue: "Ribeira" },
      ],
    });
    await eventOver(city, "Ainda tem Sessão", {
      sessions: [
        { start: "2031-03-01T20:00:00Z", venue: "Ribeira" },
        { start: "2031-03-25T20:00:00Z", venue: "Ribeira" },
      ],
    });
    await eventOver(city, "Acontecendo", {
      sessions: [{ start: "2031-03-19T20:00:00Z", end: "2031-03-20T13:00:00Z", venue: "Ribeira" }],
    });
    const { supabase } = await signedInMember(admin, { cities: [city] });

    expect(await listCuratedEvents({ supabase, clock, city: city.slug, filter: "past" })).toEqual({
      events: [
        expect.objectContaining({ title: "Encerrado", status: "confirmed", isPublished: true, isPaused: false, session: new Date("2031-03-19T20:00:00Z") }),
      ],
      hasMore: false,
    });
    const other = await signedInMember(admin, { cities: [await createCity(admin)] });
    expect((await listCuratedEvents({ supabase: other.supabase, clock, city: city.slug, filter: "past" })).events).toEqual([]);
  });

  it("lists the current Events, even taken down, and searches all of them by title", async () => {
    const city = await createCity(admin);
    await eventOver(city, "Forró antigo");
    const { id } = await eventOver(city, "Forró 100% novo", {
      sessions: [
        { start: "2031-03-01T20:00:00Z", venue: "Ribeira" },
        { start: "2031-03-25T20:00:00Z", venue: "Ribeira" },
        { start: "2031-03-26T20:00:00Z", venue: "Ribeira" },
      ],
    });
    const { supabase } = await signedInMember(admin, { cities: [city] });
    await setEventPublished({ supabase, clock, id, published: false });
    const list = async (filter: "current" | { title: string }) =>
      (await listCuratedEvents({ supabase, clock, city: city.slug, filter })).events;

    expect(await list("current")).toEqual([
      { id, title: "Forró 100% novo", status: "confirmed", isPublished: false, isPaused: false, session: new Date("2031-03-25T20:00:00Z") },
    ]);
    expect((await list({ title: "forró" })).map((event) => event.title)).toEqual(["Forró 100% novo", "Forró antigo"]);
    expect((await list({ title: "0%" })).map((event) => event.title)).toEqual(["Forró 100% novo"]);
  });
});

describe("editEvent", () => {
  it("changes only the given fields, and records nothing when Status and Sessions stay", async () => {
    const { supabase, imageStore, id, city, changes, current } = await setUp();
    const before = await current();

    const saved = await editEvent({
      supabase,
      imageStore,
      id,
      changes: {
        title: "Show corrigido",
        status: "confirmed",
        sessions: [{ start: "2031-03-25T20:00" }, { start: "2031-03-26T20:00" }],
        image: new Blob([new Uint8Array([1])], { type: "image/png" }),
      },
    });

    expect(saved).toEqual({ city: city.slug, isPublished: true, replacedImages: [] });
    expect(await current()).toEqual({
      ...before,
      title: "Show corrigido",
      imageUrl: `https://flyers.exemplo/${imageStore.published[0]}`,
    });
    expect(await changes()).toEqual([]);
    await editEvent({ supabase, imageStore, id, changes: { image: null } });
    expect((await current()).imageUrl).toBeNull();
  });

  it("deletes a replaced image only when no Event uses it, not even in another City", async () => {
    const { supabase, imageStore, id } = await setUp();
    const other = await setUp();
    const image = new Blob([new Uint8Array([1])], { type: "image/png" });
    const replace = async () => {
      const { replacedImages: urls } = await editEvent({ supabase, imageStore, id, changes: { image } });
      await removeUnusedImages({ supabase: admin, imageStore, urls });
    };
    await replace();
    const [shared] = imageStore.published;
    const url = `https://flyers.exemplo/${shared}`;
    await admin.from("event").update({ image_url: url }).eq("id", other.id);

    await replace();
    expect(imageStore.published).toContain(shared);
    const second = imageStore.published.find((name) => name !== shared)!;

    await replace();
    expect(imageStore.published).not.toContain(second);
    expect(imageStore.published).toHaveLength(2);
  });

  it("records the change of Status, visible in the agenda and on the page", async () => {
    const { supabase, imageStore, id, city, changes } = await setUp();

    await editEvent({ supabase, imageStore, id, changes: { status: "cancelled" } });

    const agenda = await getAgenda({ supabase: admin, clock, city: city.slug });
    expect(agenda!.sessions.map((session) => session.event.status)).toEqual(["cancelled", "cancelled"]);
    expect((await getEvent({ supabase: admin, city: city.slug, id }))!.status).toBe("cancelled");
    expect(await changes()).toEqual([{ kind: "status", old_value: "confirmed", new_value: "cancelled" }]);
  });

  it.each([
    ["a new time", { sessions: [{ start: "2031-03-25T21:00" }, { start: "2031-03-26T20:00" }] }],
    ["an end time", { sessions: [{ start: "2031-03-25T20:00", end: "2031-03-25T22:00" }, { start: "2031-03-26T20:00" }] }],
    ["a Session less", { sessions: [{ start: "2031-03-26T20:00" }] }],
    ["another place", { venue: { type: "text" as const, text: "Beco da Lama" } }],
  ])("records the change of Sessions: %s", async (_, edit) => {
    const { supabase, imageStore, id, changes } = await setUp();

    await editEvent({ supabase, imageStore, id, changes: edit });

    const recorded = await changes();
    expect(recorded).toHaveLength(1);
    expect(recorded[0].kind).toBe("sessions");
    expect(recorded[0].old_value).toHaveLength(2);
    expect(recorded[0].new_value).not.toEqual(recorded[0].old_value);
  });

  it("records what an Update from the Review changes too", async () => {
    const { supabase, imageStore, id, city, changes } = await setUp();
    const link = `https://www.instagram.com/p/C${crypto.randomUUID().slice(0, 10)}/`;
    const input = { city: city.slug, link, profile: "agenda", images: [testFlyer] };
    const post = await registerPostByLink({ supabase, imageStore, input });
    if (!("id" in post)) throw new Error("should register");
    const extractor = fakeExtractor({ drafts: [extractedDraft()] });
    await extractDrafts({ supabase, imageStore, extractor, clock, postId: post.id });
    const [draft] = await listReviewQueue({ supabase, city: city.slug });

    await approveAsUpdate({ supabase, imageStore, city: city.slug, id: draft.id, eventId: id, changes: { status: "postponed" } });

    expect(await changes()).toEqual([{ kind: "status", old_value: "confirmed", new_value: "postponed" }]);
  });

  it("is denied outside the Curator's Cities, before any image is published", async () => {
    const { id, imageStore, current, changes } = await setUp();
    const before = await current();
    const other = await setUp();
    const image = new Blob([new Uint8Array([1])], { type: "image/png" });

    // Without a session, the database refuses the table itself.
    for (const [supabase, refusal] of [
      [other.supabase, expect.any(EventNotFound)],
      [anonymousSupabase(), expect.objectContaining({ code: "42501" })],
    ] as const) {
      await expect(editEvent({ supabase, imageStore, id, changes: { title: "X", image } })).rejects.toEqual(refusal);
      const direct = await supabase.rpc("update_event", { target_event: id, changes: { title: "X" } });
      expect(direct.error).not.toBeNull();
      await expect(setEventPublished({ supabase, clock, id, published: false })).rejects.toEqual(refusal);
    }
    expect(await current()).toEqual(before);
    expect(await changes()).toEqual([]);
    expect(imageStore.published).toEqual([]);
  });

  it("keeps a record of changes that nobody rewrites or forges for another City", async () => {
    const { supabase, imageStore, id } = await setUp();
    const other = await setUp();
    await editEvent({ supabase, imageStore, id, changes: { status: "cancelled" } });

    const forged = { event_id: other.id, kind: "status", old_value: "confirmed", new_value: "cancelled" };
    expect((await supabase.from("event_change").insert(forged)).error).not.toBeNull();
    expect((await supabase.from("event_change").update({ new_value: "x" }).eq("event_id", id)).error).not.toBeNull();
    expect((await supabase.from("event_change").delete().eq("event_id", id)).error).not.toBeNull();
    expect((await other.supabase.from("event_change").select("id").eq("event_id", id)).data).toEqual([]);
    expect((await anonymousSupabase().from("event_change").select("id")).error).not.toBeNull();
  });
});

describe("setEventPublished", () => {
  it("takes the Event out of the agenda and of the public page, keeping the record, and puts it back", async () => {
    const { supabase, id, city, current } = await setUp();
    const before = await current();
    const inPublic = async () => ({
      agenda: (await getAgenda({ supabase: admin, clock, city: city.slug }))!.sessions.length,
      page: await getEvent({ supabase: admin, city: city.slug, id }),
    });

    await setEventPublished({ supabase, clock, id, published: false });
    expect(await inPublic()).toEqual({ agenda: 0, page: null });
    expect(await current()).toEqual({ ...before, isPublished: false });

    await setEventPublished({ supabase, clock, id, published: true });
    expect(await inPublic()).toEqual({ agenda: 2, page: before });
  });
});
