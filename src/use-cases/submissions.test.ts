import { describe, expect, it } from "vitest";
import { TERMS_VERSION } from "@/lib/terms";
import { fakeClock } from "@/testing/fake-clock";
import { fakeImageStore, testFlyer } from "@/testing/fake-image-store";
import { createCity, createEvent } from "@/testing/test-agenda";
import { signedInMember, signInAs, testEmail } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { PermissionDenied } from "./create-event";
import { getCuratedEvent } from "./get-event";
import { inviteProducerAccount, removeProducerAccount } from "./producer-accounts";
import {
  approveAsDuplicate,
  approveAsUpdate,
  approveDraft,
  getDraft,
  listReviewQueue,
  MissingReason,
  rejectDraft,
  rejectDrafts,
} from "./review";
import { suggestDuplicates } from "./similar-events";
import { getProducer, setProducerVerified } from "./producers";
import { InvalidSubmission, listSubmissions, submitEvent, type SubmissionInput } from "./submissions";

const admin = testSupabase();
const clock = fakeClock("2031-03-20T12:00:00Z");
const flyer = () => new Blob([testFlyer.bytes as BlobPart], { type: testFlyer.type });

async function createProducer(city: { id: number }, name: string): Promise<number> {
  const { data } = await admin.from("producer").insert({ city_id: city.id, name }).select("id").single().throwOnError();
  return data!.id;
}

async function setUp() {
  const city = await createCity(admin);
  const { supabase: curator } = await signedInMember(admin, { cities: [city] });
  const producerId = await createProducer(city, "Coco de Roda");
  const email = testEmail();
  await inviteProducerAccount({ supabase: curator, producerId, email });
  const account = await signInAs(email);
  const imageStore = fakeImageStore();
  const input: SubmissionInput = {
    producerId,
    title: "Coco na Calçada",
    description: "Roda aberta.",
    format: "Show",
    categories: ["Música"],
    venue: { name: "Beco da Lama", address: "Rua Dr. José Ivo, Natal" },
    sessions: [{ start: "2031-03-25T19:00", end: "2031-03-25T22:00" }],
    ageRating: "L",
    kidsArea: false,
    isFree: true,
    priceMin: null,
    priceMax: null,
    coverCharge: null,
    ticketUrl: null,
    lineup: [{ time: "19:00", name: "Abertura" }],
    parking: null,
    accessibility: [],
    contact: null,
    socials: ["@coco"],
    flyer: flyer(),
    layoutImage: flyer(),
    termsVersion: TERMS_VERSION,
  };
  const send = (changes: Partial<SubmissionInput> = {}, supabase = account) =>
    submitEvent({ supabase, admin, imageStore, clock, input: { ...input, ...changes } });
  const submissions = () => listSubmissions({ supabase: account, admin });
  const queue = () => listReviewQueue({ supabase: curator, city: city.slug });
  return { city, curator, producerId, email, account, imageStore, send, submissions, queue };
}

const eventInput = (city: string, producerId: number) => ({
  city,
  title: "Coco na Calçada",
  format: "Show",
  categories: ["Música"],
  venue: { type: "text" as const, text: "Beco da Lama" },
  sessions: [{ start: "2031-03-25T19:00" }],
  producers: [{ type: "saved" as const, id: producerId }],
});

describe("Submissions", () => {
  it("become a Draft in the same queue, with the record of the accepted terms", async () => {
    const { city, curator, producerId, email, imageStore, send, submissions, queue } = await setUp();
    const { id } = await send();

    const [queued] = await queue();
    expect(queued).toMatchObject({
      title: "Coco na Calçada",
      origin: { type: "submission", producer: "Coco de Roda" },
    });
    expect(await getDraft({ supabase: curator, imageStore, id: queued.id })).toMatchObject({
      city: city.slug,
      description: "Roda aberta.",
      venue: "Beco da Lama, Rua Dr. José Ivo, Natal",
      sessions: [{ start: "2031-03-25T19:00", end: "2031-03-25T22:00" }],
      isFree: true,
      kidsArea: false,
      accessibility: [],
      origin: {
        type: "submission",
        producer: { id: producerId, name: "Coco de Roda" },
        imageUrls: [expect.stringContaining("submission-")],
        layoutUrl: expect.stringContaining("submission-"),
      },
    });
    expect(await submissions()).toMatchObject([{ id, title: "Coco na Calçada", status: "in-review" }]);
    const { data } = await admin.from("submission").select("email, terms_version, submitted_at").eq("id", id).single();
    expect(data).toEqual({ email, terms_version: TERMS_VERSION, submitted_at: expect.any(String) });
  });

  it("once approved, the Event is live, linked to the Producer and credited to them", async () => {
    const { city, curator, producerId, imageStore, send, submissions, queue } = await setUp();
    await send();
    const [{ id }] = await queue();
    const event = await approveDraft({ supabase: curator, imageStore, id, input: eventInput(city.slug, producerId) });

    expect(await getCuratedEvent({ supabase: curator, id: event.id })).toMatchObject({
      isPublished: true,
      producers: [{ id: producerId }],
      submittedBy: [{ id: producerId, name: "Coco de Roda" }],
      sources: [],
      imageUrl: expect.stringContaining("submission-"),
      layoutImageUrl: expect.stringContaining("submission-"),
    });
    expect(await submissions()).toMatchObject([{ status: "approved", eventId: event.id, isPublished: true }]);
    expect(await queue()).toEqual([]);
    expect(imageStore.storedCount()).toBe(0);

    await admin.from("event").update({ unpublished_at: "2031-03-21T12:00:00Z" }).eq("id", event.id).throwOnError();
    expect(await submissions()).toMatchObject([{ status: "approved", isPublished: false }]);
  });

  it("are rejected only one by one, with a reason the Producer reads", async () => {
    const { curator, imageStore, send, submissions, queue } = await setUp();
    await send();
    const [{ id }] = await queue();
    expect(await rejectDrafts({ supabase: curator, imageStore, ids: [id] })).toBe(0);
    await expect(rejectDraft({ supabase: curator, imageStore, id, reason: " " })).rejects.toThrow(MissingReason);
    expect((await curator.rpc("reject_draft", { draft_id: id })).error?.code).toBe("23514");
    expect(await queue()).toHaveLength(1);
    expect(imageStore.storedCount()).toBe(2);

    await rejectDraft({ supabase: curator, imageStore, id, reason: "Falta o endereço." });
    expect(await submissions()).toMatchObject([{ status: "rejected", reason: "Falta o endereço." }]);
    expect(await queue()).toEqual([]);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("suggest an already published Event, which gains the Producer as a duplicate or an Update", async () => {
    const { city, curator, producerId, imageStore, send, submissions, queue } = await setUp();
    const published = await createEvent(admin, {
      city,
      title: "Coco na Calçada",
      sessions: [{ start: "2031-03-25T22:00:00Z", venue: "Beco da Lama, Rua Dr. José Ivo" }],
    });
    await send();
    const [duplicate] = await queue();
    expect(await suggestDuplicates({ supabase: curator, draftId: duplicate.id })).toMatchObject([{ id: published.id }]);
    await approveAsDuplicate({ supabase: curator, imageStore, id: duplicate.id, eventId: published.id });
    const linked = { producers: [{ id: producerId }], submittedBy: [{ id: producerId }] };
    expect(await getCuratedEvent({ supabase: curator, id: published.id })).toMatchObject(linked);

    await send({ title: "Coco na Calçada, edição nova" });
    const [update] = await queue();
    await approveAsUpdate({
      supabase: curator,
      imageStore,
      id: update.id,
      city: city.slug,
      eventId: published.id,
      changes: { title: "Coco na Calçada, edição nova" },
    });
    expect(await getCuratedEvent({ supabase: curator, id: published.id })).toMatchObject({
      ...linked,
      title: "Coco na Calçada, edição nova",
    });
    expect(await submissions()).toMatchObject([
      { status: "approved", eventId: published.id },
      { status: "approved", eventId: published.id },
    ]);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("of a verified Producer are published at once, until a Curator takes the mark away", async () => {
    const { curator, producerId, imageStore, send, submissions, queue } = await setUp();
    await setProducerVerified({ supabase: curator, id: producerId, verified: true });

    expect(await send()).toMatchObject({ isPublished: true });
    expect(await queue()).toEqual([]);
    const [sent] = await submissions();
    expect(sent).toMatchObject({ status: "approved", isPublished: true });
    const eventId = sent.status === "approved" ? sent.eventId! : 0;
    expect(await getCuratedEvent({ supabase: curator, id: eventId })).toMatchObject({
      isPublished: true,
      title: "Coco na Calçada",
      format: "Show",
      categories: ["Música"],
      sessions: [
        {
          start: new Date("2031-03-25T22:00:00Z"),
          end: new Date("2031-03-26T01:00:00Z"),
          venue: { name: "Beco da Lama, Rua Dr. José Ivo, Natal" },
        },
      ],
      isFree: true,
      lineup: [{ time: "19:00", name: "Abertura" }],
      producers: [{ id: producerId }],
      submittedBy: [{ id: producerId }],
      imageUrl: expect.stringContaining("submission-"),
      layoutImageUrl: expect.stringContaining("submission-"),
    });
    expect(imageStore.storedCount()).toBe(0);
    expect(imageStore.published).toHaveLength(2);

    await setProducerVerified({ supabase: curator, id: producerId, verified: false });
    expect(await send()).toMatchObject({ isPublished: false });
    expect(await queue()).toHaveLength(1);
  });

  it("are not published when the mark is taken away meanwhile", async () => {
    const { producerId, email, queue } = await setUp();
    // The server saw it as verified; the database no longer does.
    const { error } = await admin.rpc("submit_event", {
      account: email,
      target_producer: producerId,
      terms: TERMS_VERSION,
      input: { title: "X", images: [] },
      event: {},
    });
    expect(error?.code).toBe("42501");
    expect(await queue()).toEqual([]);
  });

  it("only a Curator of the City marks a Producer as verified", async () => {
    const { curator, account, producerId } = await setUp();
    const { supabase: outsider } = await signedInMember(admin, { cities: [await createCity(admin)] });
    for (const supabase of [outsider, account]) {
      await expect(setProducerVerified({ supabase, id: producerId, verified: true })).rejects.toThrow(PermissionDenied);
      expect((await supabase.from("producer").update({ verified: true }).eq("id", producerId)).error?.code).toBe("42501");
    }
    expect((await curator.from("producer").insert({ city_id: 1, name: "X", verified: true })).error?.code).toBe("42501");
    expect((await getProducer({ supabase: curator, id: producerId }))?.verified).toBe(false);
  });

  it("are refused when incomplete, invalid or over, without leaving images behind", async () => {
    const { imageStore, send, queue } = await setUp();
    const invalid: Partial<SubmissionInput>[] = [
      { title: " " },
      { description: "" },
      { categories: [] },
      { categories: ["Inventada"] },
      { format: "Inventado" },
      { venue: { name: "Beco", address: "" } },
      { sessions: [] },
      { sessions: [{ start: "2031-03-25T19:00", end: "2031-03-25T18:00" }] },
      { sessions: [{ start: "2031-03-19T19:00", end: null }] },
      { socials: [] },
      { ticketUrl: "javascript:alert(1)" },
      { termsVersion: "2020-01-01" },
      { ageRating: null as never },
      { isFree: null as never },
    ];
    for (const changes of invalid) await expect(send(changes), JSON.stringify(changes)).rejects.toThrow(InvalidSubmission);
    expect(await queue()).toEqual([]);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("come only from whoever takes care of the page", async () => {
    const { city, curator, producerId, email, account, imageStore, send, queue } = await setUp();
    const other = await createProducer(city, "Outro");
    await expect(send({ producerId: other })).rejects.toThrow(PermissionDenied);
    await expect(send({}, curator)).rejects.toThrow(PermissionDenied);

    // Not around the server either.
    const direct = { account: email, target_producer: producerId, terms: "x", input: {} };
    expect((await account.rpc("submit_event", direct)).error?.code).toBe("42501");
    const { error } = await admin.rpc("submit_event", { ...direct, target_producer: other });
    expect(error?.code).toBe("42501");

    await removeProducerAccount({ supabase: curator, producerId, email });
    await expect(send()).rejects.toThrow(PermissionDenied);
    expect(await queue()).toEqual([]);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("are seen and changed by nobody else", async () => {
    const { city, curator, account, imageStore, send, submissions, queue } = await setUp();
    const { id } = await send();
    const otherEmail = testEmail();
    const other = await createProducer(city, "Outro");
    await inviteProducerAccount({ supabase: curator, producerId: other, email: otherEmail });
    const neighbour = await signInAs(otherEmail);
    const { supabase: outsider } = await signedInMember(admin, { cities: [await createCity(admin)] });

    for (const supabase of [neighbour, outsider]) {
      expect((await supabase.from("submission").select("id").eq("id", id)).data).toEqual([]);
    }
    expect(await listSubmissions({ supabase: neighbour, admin })).toEqual([]);
    for (const supabase of [account, neighbour, outsider]) {
      const approved = await supabase.from("submission").update({ status: "approved" }).eq("id", id).select("id");
      expect(approved.data).toEqual([]);
      expect((await supabase.from("draft").select("id")).data).toEqual([]);
    }
    const [{ id: draft }] = await queue();
    await expect(rejectDraft({ supabase: outsider, imageStore, id: draft, reason: "x" })).rejects.toThrow();
    // Nobody reads the e-mail of the record.
    expect((await curator.from("submission").select("email")).error?.code).toBe("42501");
    expect(await submissions()).toMatchObject([{ status: "in-review" }]);
  });
});
