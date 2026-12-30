import { describe, expect, it } from "vitest";
import { createCity } from "@/testing/test-agenda";
import { fakeImageStore, testFlyer } from "@/testing/fake-image-store";
import { fakeExtractor, extractedDraft } from "@/testing/fake-extractor";
import { signedInMember } from "@/testing/test-member";
import { fakeClock } from "@/testing/fake-clock";
import { testSupabase } from "@/testing/test-supabase";
import { getAgenda } from "./get-agenda";
import { getEvent } from "./get-event";
import { PermissionDenied } from "./create-event";
import { ExtractionFailed, extractDrafts, type DraftExtractor } from "./extract-drafts";
import { InvalidPost, registerPostByLink } from "./register-post";
import {
  approveDraft,
  getDraft,
  listPosts,
  listReviewQueue,
  DraftNotFound,
  isDraftOver,
  rejectDraft,
  rejectDrafts,
} from "./review";

const admin = testSupabase();
const clock = fakeClock("2026-12-13T15:00:00Z");

async function setUpCurator() {
  const city = await createCity(admin);
  const curator = await signedInMember(admin, { cities: [city] });
  return { city, supabase: curator.supabase, imageStore: fakeImageStore() };
}

async function extractedPost(
  { city, supabase, imageStore }: Awaited<ReturnType<typeof setUpCurator>>,
  drafts: unknown[],
  link = postLink(),
) {
  const post = await registerPostByLink({
    supabase,
    imageStore,
    input: { city: city.slug, link, profile: "agendanatal", caption: "caption", images: [testFlyer] },
  });
  if (!("id" in post)) throw new Error("should register");
  await extractDrafts({ supabase, imageStore, extractor: fakeExtractor({ drafts }), clock, postId: post.id });
  return { link: link.split("?")[0] };
}

const approvedInput = (city: string) => ({
  city,
  title: "Forró na Ribeira com Dona Joana",
  description: "Trios pé de serra.",
  format: "Show",
  categories: ["Música", "Dança"],
  venue: { type: "text" as const, text: "Largo da Rua Chile" },
  sessions: [{ start: "2026-12-20T20:00" }],
  ageRating: "L" as const,
  kidsArea: null,
  accessibility: ["Libras" as const],
  socials: null,
});

function postLink() {
  return `https://www.instagram.com/p/C${crypto.randomUUID().slice(0, 10)}/?igsh=abc`;
}

describe("pasting a post link", () => {
  it("registers the Post and extracts a Draft that enters the Review queue next to the flyer and the caption", async () => {
    const { city, supabase, imageStore } = await setUpCurator();
    const link = postLink();
    const extractor = fakeExtractor({ drafts: [extractedDraft()] });

    const post = await registerPostByLink({
      supabase,
      imageStore,
      input: { city: city.slug, link, profile: "@AgendaNatal", caption: "Forró sábado!", images: [testFlyer] },
    });
    if (!("id" in post)) throw new Error("should register");
    const { drafts } = await extractDrafts({ supabase, imageStore, extractor, clock, postId: post.id });

    expect(drafts).toBe(1);
    expect(extractor.inputs[0]).toMatchObject({
      images: [testFlyer],
      caption: "Forró sábado!",
      today: "2026-12-13",
      formats: expect.arrayContaining(["Show", "Sarau"]),
      categories: expect.arrayContaining(["Música", "Teatro"]),
    });
    const queue = await listReviewQueue({ supabase, city: city.slug });
    expect(queue).toEqual([
      { id: expect.any(Number), title: "Forró na Ribeira", firstSession: "2026-12-20T20:00", sessions: [{ start: "2026-12-20T20:00", end: null }], origin: { type: "post", profile: "agendanatal" } },
    ]);
    expect(await getDraft({ supabase, imageStore, id: queue[0].id })).toEqual({
      id: queue[0].id,
      city: city.slug,
      title: "Forró na Ribeira",
      description: "Trios pé de serra.",
      format: "Show",
      categories: ["Música"],
      venue: "Largo da Rua Chile",
      sessions: [{ start: "2026-12-20T20:00", end: null }],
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
      accessibility: null,
      socials: null,
      origin: {
        type: "post",
        profile: "agendanatal",
        link: link.split("?")[0],
        caption: "Forró sábado!",
        imageUrls: [expect.stringMatching(/^https:\/\/posts\.exemplo\//)],
      },
    });
    expect(await listPosts({ supabase, city: city.slug })).toEqual([
      expect.objectContaining({ profile: "agendanatal", link: link.split("?")[0], status: "processed" }),
    ]);
  });

  it("creates several Drafts from one Post, and the queue sorts them by first Session", async () => {
    const curator = await setUpCurator();
    await extractedPost(curator, [
      extractedDraft({ title: "Sarau", sessions: [{ start: "2026-12-22T19:00", end: null }] }),
      extractedDraft({ title: "Sem data", sessions: [] }),
      extractedDraft({
        title: "Feira",
        sessions: [
          { start: "2026-12-27T09:00", end: null },
          { start: "2026-12-18T09:00", end: "2026-12-18T17:00" },
        ],
      }),
    ]);

    const queue = await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug });
    expect(queue.map(({ title, firstSession }) => [title, firstSession])).toEqual([
      ["Feira", "2026-12-18T09:00"],
      ["Sarau", "2026-12-22T19:00"],
      ["Sem data", null],
    ]);
  });

  it("discards a Post that is not an Event, keeping only the minimal data", async () => {
    const curator = await setUpCurator();
    await extractedPost(curator, []);

    expect(await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug })).toEqual([]);
    expect(await listPosts({ supabase: curator.supabase, city: curator.city.slug })).toEqual([
      expect.objectContaining({ profile: "agendanatal", link: null, status: "discarded" }),
    ]);
    expect(curator.imageStore.storedCount()).toBe(0);
  });

  it("does not register a link already seen again, even with other URL parameters", async () => {
    const curator = await setUpCurator();
    const { link } = await extractedPost(curator, [extractedDraft()]);

    const repeated = await registerPostByLink({
      supabase: curator.supabase,
      imageStore: curator.imageStore,
      input: {
        city: curator.city.slug,
        link: link.replace("www.", "") + "?img_index=2",
        profile: "agendanatal",
        caption: "",
        images: [testFlyer],
      },
    });

    expect(repeated).toEqual({ alreadyRegistered: true });
    expect(await listPosts({ supabase: curator.supabase, city: curator.city.slug })).toHaveLength(1);
    expect(curator.imageStore.storedCount()).toBe(1);
  });

  it("leaves the Post pending when the extraction fails, saying why until it works", async () => {
    const { city, supabase, imageStore } = await setUpCurator();
    const post = await registerPostByLink({
      supabase,
      imageStore,
      input: { city: city.slug, link: postLink(), profile: "agendanatal", caption: "", images: [testFlyer] },
    });
    if (!("id" in post)) throw new Error("should register");
    const extract = (extractor: DraftExtractor) => extractDrafts({ supabase, imageStore, extractor, clock, postId: post.id });
    const failWith = (error: Error): DraftExtractor => ({ extract: () => Promise.reject(error) });
    const listed = async () => (await listPosts({ supabase, city: city.slug }))[0];

    for (const [extractor, reason] of [
      [fakeExtractor("cut off {"), "invalid"],
      [fakeExtractor({ drafts: "x" }), "invalid"],
      // Not the same as a post without events.
      [fakeExtractor({ drafts: [extractedDraft({ title: "" })] }), "invalid"],
      [failWith(new ExtractionFailed("no-credit", "Gemini responded 402")), "no-credit"],
      [failWith(new TypeError("fetch failed")), "unavailable"],
    ] as const) {
      await expect(extract(extractor)).rejects.toMatchObject({ reason });
      expect(await listed()).toMatchObject({ status: "pending", extractionFailure: reason });
    }

    await extract(fakeExtractor({ drafts: [extractedDraft()] }));
    expect(await listed()).toMatchObject({ status: "processed", extractionFailure: null });
  });

  it("keeps every event of the post, leaving out only the invalid fields", async () => {
    const curator = await setUpCurator();
    await extractedPost(curator, [
      extractedDraft({ title: "Inteiro" }),
      extractedDraft({ title: " " }),
      extractedDraft({
        title: "Com erros",
        image: "1",
        ageRating: "livre",
        priceMin: -5,
        kidsArea: "sim",
        parking: ["Na rua", "Em Marte"],
        accessibility: "Libras",
        lineup: [{ time: null, name: "Dona Joana" }, { name: 3 }],
        sessions: [
          { start: "2026-12-20T24:00", end: null },
          { start: "2026-12-21T20:00", end: "tarde" },
          { start: "2026-12-22T25:00", end: null },
        ],
      }),
    ]);

    const queue = await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug });
    expect(queue.map(({ title }) => title).sort()).toEqual(["Com erros", "Inteiro"]);
    const { id } = queue.find(({ title }) => title === "Com erros")!;
    const draft = await getDraft({ supabase: curator.supabase, imageStore: curator.imageStore, id });
    expect(draft).toMatchObject({
      ageRating: null,
      priceMin: null,
      kidsArea: null,
      parking: ["Na rua"],
      accessibility: null,
      lineup: [{ time: null, name: "Dona Joana" }],
      sessions: [
        { start: "2026-12-21T00:00", end: null },
        { start: "2026-12-21T20:00", end: null },
      ],
    });
  });

  it("approves the corrected Draft as a new Event, with the flyer copied and credit to the post's profile", async () => {
    const curator = await setUpCurator();
    const { link } = await extractedPost(curator, [extractedDraft()]);
    const [draft] = await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug });

    const { id } = await approveDraft({
      supabase: curator.supabase,
      imageStore: curator.imageStore,
      id: draft.id,
      input: approvedInput(curator.city.slug),
    });

    expect(await getEvent({ supabase: admin, city: curator.city.slug, id })).toMatchObject({
      title: "Forró na Ribeira com Dona Joana",
      imageUrl: `https://flyers.exemplo/${curator.imageStore.published[0]}`,
      categories: ["Dança", "Música"],
      ageRating: "L",
      kidsArea: null,
      accessibility: ["Libras"],
      socials: null,
      sources: [{ profile: "agendanatal", link }],
    });
    const agenda = await getAgenda({ supabase: admin, clock, city: curator.city.slug });
    expect(agenda?.sessions.map((session) => session.event.id)).toEqual([id]);
    expect(await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug })).toEqual([]);
    expect(await listPosts({ supabase: curator.supabase, city: curator.city.slug })).toEqual([
      expect.objectContaining({ link, status: "processed" }),
    ]);
    expect(curator.imageStore.storedCount()).toBe(0);
  });

  it("keeps the Post's flyer until its last Draft is reviewed", async () => {
    const curator = await setUpCurator();
    await extractedPost(curator, [extractedDraft({ title: "A" }), extractedDraft({ title: "B" })]);
    const [first, second] = await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug });

    await approveDraft({
      supabase: curator.supabase,
      imageStore: curator.imageStore,
      id: first.id,
      input: approvedInput(curator.city.slug),
    });
    expect(curator.imageStore.storedCount()).toBe(1);

    await approveDraft({
      supabase: curator.supabase,
      imageStore: curator.imageStore,
      id: second.id,
      input: approvedInput(curator.city.slug),
    });
    expect(curator.imageStore.storedCount()).toBe(0);
    expect(curator.imageStore.published).toHaveLength(2);
  });

  it("rejecting deletes the Draft and leaves the Post discarded with minimal data", async () => {
    const curator = await setUpCurator();
    await extractedPost(curator, [extractedDraft()]);
    const [draft] = await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug });

    await rejectDraft({ supabase: curator.supabase, imageStore: curator.imageStore, id: draft.id });

    expect(await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug })).toEqual([]);
    expect(await listPosts({ supabase: curator.supabase, city: curator.city.slug })).toEqual([
      expect.objectContaining({ profile: "agendanatal", link: null, status: "discarded" }),
    ]);
    expect(curator.imageStore.storedCount()).toBe(0);
  });

  it("keeps the Post processed when another of its Drafts already became an Event", async () => {
    const curator = await setUpCurator();
    const { link } = await extractedPost(curator, [extractedDraft({ title: "A" }), extractedDraft({ title: "B" })]);
    const [first, second] = await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug });

    await approveDraft({
      supabase: curator.supabase,
      imageStore: curator.imageStore,
      id: first.id,
      input: approvedInput(curator.city.slug),
    });
    await rejectDraft({ supabase: curator.supabase, imageStore: curator.imageStore, id: second.id });

    expect(await listPosts({ supabase: curator.supabase, city: curator.city.slug })).toEqual([
      expect.objectContaining({ link, status: "processed" }),
    ]);
    expect(curator.imageStore.storedCount()).toBe(0);
  });

  it("rejects several Drafts at once, discarding only the Posts with nothing left", async () => {
    const curator = await setUpCurator();
    const { supabase, imageStore, city } = curator;
    await extractedPost(curator, [extractedDraft({ title: "A1" }), extractedDraft({ title: "A2" })]);
    await extractedPost(curator, [extractedDraft({ title: "B1" }), extractedDraft({ title: "B2" })]);
    const other = await setUpCurator();
    await extractedPost(other, [extractedDraft({ title: "Other" })]);
    const queue = await listReviewQueue({ supabase, city: city.slug });
    const [othersDraft] = await listReviewQueue({ supabase: other.supabase, city: other.city.slug });
    const ids = queue.filter(({ title }) => title !== "B2").map(({ id }) => id);

    // Another City's Draft is skipped, as is one already reviewed.
    expect(await rejectDrafts({ supabase, imageStore, ids: [...ids, othersDraft.id] })).toBe(3);
    expect(await rejectDrafts({ supabase, imageStore, ids })).toBe(0);

    expect((await listReviewQueue({ supabase, city: city.slug })).map(({ title }) => title)).toEqual(["B2"]);
    expect((await listPosts({ supabase, city: city.slug })).map(({ status }) => status).sort()).toEqual([
      "discarded",
      "processed",
    ]);
    expect(imageStore.storedCount()).toBe(1);
    expect(await listReviewQueue({ supabase: other.supabase, city: other.city.slug })).toHaveLength(1);
    expect(other.imageStore.storedCount()).toBe(1);
  });

  it.each([
    ["no date", [], false],
    ["earlier today", [{ start: "2026-12-27T10:00", end: null }], true],
    ["still going on", [{ start: "2026-12-27T10:00", end: "2026-12-27T18:00" }], false],
    ["over", [{ start: "2026-12-27T10:00", end: "2026-12-27T11:00" }], true],
    ["today without a time", [{ start: "2026-12-27T00:00", end: null }], false],
    ["yesterday without a time", [{ start: "2026-12-26T00:00", end: null }], true],
    ["last day without a time", [{ start: "2026-12-20T00:00", end: "2026-12-27T00:00" }], false],
    ["one date left", [{ start: "2026-12-20T10:00", end: null }, { start: "2026-12-28T10:00", end: null }], false],
  ])("knows whether a Draft is over: %s", (_, sessions, over) => {
    expect(isDraftOver({ sessions }, "2026-12-27T12:00")).toBe(over);
  });

  it("reads the whole carousel and publishes each Event with the image it came from", async () => {
    const curator = await setUpCurator();
    const { city, supabase, imageStore } = curator;
    const slides = [1, 2, 3].map((byte) => ({ bytes: new Uint8Array([byte]), type: "image/png" }));
    const post = await registerPostByLink({
      supabase,
      imageStore,
      input: { city: city.slug, link: postLink(), profile: "agendanatal", caption: "", images: slides },
    });
    if (!("id" in post)) throw new Error("should register");
    const extractor = fakeExtractor({
      drafts: [
        extractedDraft({ title: "A", image: 3 }),
        extractedDraft({ title: "B", image: 9 }),
        extractedDraft({ title: "C", image: null }),
      ],
    });
    await extractDrafts({ supabase, imageStore, extractor, clock, postId: post.id });
    expect(extractor.inputs[0].images).toEqual(slides);

    const { data } = await supabase.from("collected_post").select("images").eq("id", post.id).single();
    const [cover, second, third] = data!.images.map((path: string) => `https://posts.exemplo/${path}`);
    const queue = await listReviewQueue({ supabase, city: city.slug });
    const imagesOf = async (title: string) =>
      (await getDraft({ supabase, imageStore, id: queue.find((draft) => draft.title === title)!.id }))!.origin.imageUrls;
    expect(await imagesOf("A")).toEqual([third, cover, second]);
    // An image that does not exist falls back to the cover.
    expect(await imagesOf("B")).toEqual([cover, second, third]);
    expect(await imagesOf("C")).toEqual([cover, second, third]);

    for (const draft of queue) {
      await approveDraft({ supabase, imageStore, id: draft.id, input: approvedInput(city.slug) });
    }
    expect(imageStore.published.map((path) => `https://posts.exemplo/${path}`)).toEqual([third, cover, cover]);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("lets a discarded Post be pasted again, with more images", async () => {
    const curator = await setUpCurator();
    const { city, supabase, imageStore } = curator;
    const link = postLink();
    await extractedPost(curator, [], link);
    const input = { city: city.slug, link, profile: "@outro_perfil", caption: "Agora vai", images: [testFlyer, testFlyer] };

    const again = await registerPostByLink({ supabase, imageStore, input });

    expect(again).toHaveProperty("id");
    expect(await listPosts({ supabase, city: city.slug })).toEqual([
      expect.objectContaining({ profile: "outro_perfil", link: link.split("?")[0], status: "pending" }),
    ]);
    expect(imageStore.storedCount()).toBe(2);
    expect(await registerPostByLink({ supabase, imageStore, input })).toEqual({ alreadyRegistered: true });
    expect(imageStore.storedCount()).toBe(2);
  });

  it("does not register more images than a carousel has", async () => {
    const { city, supabase, imageStore } = await setUpCurator();
    const images = Array.from({ length: 21 }, () => testFlyer);

    await expect(
      registerPostByLink({ supabase, imageStore, input: { city: city.slug, link: postLink(), profile: "x", images } }),
    ).rejects.toThrow(InvalidPost);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("does not let the Curator of another City see, approve, reject or register Posts", async () => {
    const curator = await setUpCurator();
    await extractedPost(curator, [extractedDraft()]);
    const [draft] = await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug });
    const other = await signedInMember(admin, { cities: [await createCity(admin)] });
    const imageStore = fakeImageStore();

    expect(await listReviewQueue({ supabase: other.supabase, city: curator.city.slug })).toEqual([]);
    expect(await getDraft({ supabase: other.supabase, imageStore, id: draft.id })).toBeNull();
    await expect(
      approveDraft({ supabase: other.supabase, imageStore, id: draft.id, input: approvedInput(curator.city.slug) }),
    ).rejects.toThrow(DraftNotFound);
    await expect(rejectDraft({ supabase: other.supabase, imageStore, id: draft.id })).rejects.toThrow(
      DraftNotFound,
    );
    await expect(
      registerPostByLink({
        supabase: other.supabase,
        imageStore,
        input: { city: curator.city.slug, link: postLink(), profile: "x", caption: "", images: [testFlyer] },
      }),
    ).rejects.toThrow(PermissionDenied);
    expect(await listReviewQueue({ supabase: curator.supabase, city: curator.city.slug })).toHaveLength(1);
  });

  it("does not let a Post point to another Post's flyer nor link a Draft or Event to a Post from another City", async () => {
    const curator = await setUpCurator();
    await extractedPost(curator, [extractedDraft()]);
    const [{ id: postId }] = await listPosts({ supabase: curator.supabase, city: curator.city.slug });
    const other = await setUpCurator();
    await extractedPost(other, [extractedDraft()]);
    const [othersDraft] = await listReviewQueue({ supabase: other.supabase, city: other.city.slug });
    const { data: othersPost } = await admin
      .from("draft")
      .select("post_id, collected_post(images)")
      .eq("id", othersDraft.id)
      .single()
      .overrideTypes<{ post_id: number; collected_post: { images: string[] } }, { merge: false }>();

    const hijack = await curator.supabase
      .from("collected_post")
      .update({ images: othersPost!.collected_post.images })
      .eq("id", postId);
    expect(hijack.error).not.toBeNull();
    const foreignDraft = await curator.supabase
      .from("draft")
      .insert({ post_id: othersPost!.post_id, city_id: curator.city.id, title: "x" });
    expect(foreignDraft.error).not.toBeNull();
  });
});
