import { describe, expect, it } from "vitest";
import { TERMS_VERSION } from "@/lib/terms";
import { fakeClock } from "@/testing/fake-clock";
import { fakeImageStore, testFlyer } from "@/testing/fake-image-store";
import { createCity, createEvent } from "@/testing/test-agenda";
import { signedInMember, signInAs, testEmail } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { PermissionDenied } from "./create-event";
import { getOwnEvent, listOwnEvents, requestEventChange, type ChangeRequestInput } from "./event-change-requests";
import { getCuratedEvent } from "./get-event";
import { inviteProducerAccount } from "./producer-accounts";
import { setProducerVerified } from "./producers";
import { approveAsUpdate, approveDraft, getDraft, listReviewQueue, rejectDraft } from "./review";
import { InvalidSubmission, listSubmissions } from "./submissions";

const admin = testSupabase();
const clock = fakeClock("2031-03-20T12:00:00Z");
const image = () => new Blob([testFlyer.bytes as BlobPart], { type: testFlyer.type });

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
  const link = (event: { id: number }, producer = producerId) =>
    admin.from("event_producer").insert({ event_id: event.id, producer_id: producer, city_id: city.id, position: 1 }).throwOnError();
  const publish = async (title: string, start = "2031-03-25T22:00:00Z", fields: object = {}) => {
    const event = await createEvent(admin, { city, title, sessions: [{ start, venue: "Ribeira" }], ...fields });
    await link(event);
    return event.id;
  };
  const eventId = await publish("Coco na Calçada");
  const request = (changes: Partial<ChangeRequestInput>, supabase = account) =>
    requestEventChange({
      supabase,
      admin,
      imageStore,
      clock,
      input: { producerId, eventId, termsVersion: TERMS_VERSION, ...changes },
    });
  return {
    city, curator, producerId, eventId, email, account, imageStore, link, publish, request,
    event: () => getCuratedEvent({ supabase: curator, id: eventId }),
    queue: () => listReviewQueue({ supabase: curator, city: city.slug }),
    changes: async () => (await admin.from("event_change").select("kind").eq("event_id", eventId)).data,
    submissions: () => listSubmissions({ supabase: account, admin }),
  };
}

describe("Event change requests", () => {
  it("wait for the Curator, who sees what was asked and applies only what they accept", async () => {
    const { city, curator, producerId, eventId, imageStore, request, event, queue, changes, submissions } = await setUp();
    const before = await event();
    await request({
      status: "postponed",
      title: "Coco, edição nova",
      sessions: [{ start: "2031-04-02T20:00", end: null }],
      isFree: false,
      priceMin: 10,
      priceMax: null,
      flyer: image(),
      layoutImage: image(),
    });

    expect(await event()).toEqual(before);
    expect(await changes()).toEqual([]);
    const [queued] = await queue();
    expect(queued).toMatchObject({
      title: "Coco, edição nova",
      firstSession: "2031-04-02T20:00",
      origin: { type: "submission", producer: "Coco de Roda", isChange: true },
    });
    const draft = await getDraft({ supabase: curator, imageStore, id: queued.id });
    expect(draft).toMatchObject({
      priceMin: 10,
      origin: {
        producer: { id: producerId },
        imageUrls: [expect.stringContaining("submission-")],
        layoutUrl: expect.stringContaining("submission-"),
        change: { eventId, status: "postponed" },
      },
    });
    const { fields } = (draft!.origin as { change: { fields: string[] } }).change;
    expect(fields.toSorted()).toEqual(["flyer", "layout", "price", "sessions", "status", "title"]);
    expect(await submissions()).toMatchObject([{ title: "Coco na Calçada", isChange: true, status: "in-review" }]);

    await approveAsUpdate({
      supabase: curator,
      imageStore,
      id: queued.id,
      city: city.slug,
      eventId,
      changes: { status: "postponed", flyer: true, layoutImage: null },
    });
    expect(await event()).toMatchObject({
      title: "Coco na Calçada",
      status: "postponed",
      isFree: null,
      sessions: before!.sessions,
      imageUrl: expect.stringContaining("submission-"),
      layoutImageUrl: expect.stringContaining("submission-"),
      // Not the source of the Event.
      submittedBy: [],
    });
    expect(await changes()).toEqual([{ kind: "status" }]);
    expect(await submissions()).toMatchObject([{ status: "approved", eventId, isChange: true }]);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("of a verified Producer take effect at once, changing nothing else", async () => {
    const { curator, producerId, imageStore, request, event, queue, changes, submissions } = await setUp();
    await setProducerVerified({ supabase: curator, id: producerId, verified: true });

    expect(await request({ sessions: [{ start: "2031-03-26T20:00", end: "2031-03-26T22:00" }], flyer: image() })).toMatchObject({
      isApplied: true,
    });
    const changed = await event();
    expect(changed).toMatchObject({
      title: "Coco na Calçada",
      status: "confirmed",
      sessions: [{ start: new Date("2031-03-26T23:00:00Z"), end: new Date("2031-03-27T01:00:00Z"), venue: { name: "Ribeira" } }],
      submittedBy: [],
      producers: [{ id: producerId }],
    });
    expect(await changes()).toEqual([{ kind: "sessions" }]);
    expect(await queue()).toEqual([]);

    // The replaced flyer is no longer public.
    await request({ flyer: image() });
    expect((await event())!.imageUrl).not.toBe(changed!.imageUrl);
    expect(imageStore.published).toHaveLength(1);
    await request({ status: "cancelled", venue: { name: "Beco da Lama", address: "Cidade Alta" }, socials: null });
    expect(await event()).toMatchObject({ status: "cancelled", sessions: [{ venue: { name: "Beco da Lama, Cidade Alta" } }] });
    expect(await submissions()).toHaveLength(3);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("do not take effect when the mark is taken away meanwhile", async () => {
    const { producerId, eventId, email, event } = await setUp();
    const { error } = await admin.rpc("submit_event_change", {
      account: email,
      target_producer: producerId,
      target_event: eventId,
      terms: TERMS_VERSION,
      fields: ["title"],
      new_status: null,
      input: { title: "X", images: [] },
      changes: { title: "X" },
    });
    expect(error?.code).toBe("42501");
    expect((await event())!.title).toBe("Coco na Calçada");
  });

  it("are only for the Events linked to the person's own pages", async () => {
    const { city, curator, producerId, email, account, imageStore, link, publish, request, queue } = await setUp();
    const other = await createProducer(city, "Outro");
    const foreign = await createEvent(admin, { city, title: "De outro", sessions: [{ start: "2031-03-25T22:00:00Z", venue: "X" }] });
    await link(foreign, other);
    const down = await publish("Fora do ar");
    await admin.from("event").update({ unpublished_at: "2031-03-19T12:00:00Z" }).eq("id", down).throwOnError();
    const over = await publish("Encerrado", "2031-03-10T22:00:00Z");

    for (const eventId of [foreign.id, down, over, 0]) {
      await expect(request({ eventId, title: "X", flyer: image() }), String(eventId)).rejects.toThrow(InvalidSubmission);
      expect(await getOwnEvent({ supabase: account, admin, clock, producerId, id: eventId })).toBeNull();
    }
    await expect(request({ producerId: other, eventId: foreign.id, title: "X" })).rejects.toThrow(PermissionDenied);
    await expect(request({ title: "X" }, curator)).rejects.toThrow(PermissionDenied);

    // Not around the server either.
    const direct = { account: email, target_producer: producerId, target_event: foreign.id, terms: "x", fields: ["title"], new_status: null, input: {} };
    expect((await admin.rpc("submit_event_change", direct)).error?.code).toBe("42501");
    expect((await account.rpc("submit_event_change", direct)).error?.code).toBe("42501");
    expect(await queue()).toEqual([]);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("are refused when empty or invalid, without leaving images behind", async () => {
    const { imageStore, request, queue } = await setUp();
    const invalid: Partial<ChangeRequestInput>[] = [
      {},
      { title: " " },
      { status: "unpublished" as never },
      { format: "Inventado" },
      { categories: ["Inventada"] },
      { sessions: [] },
      { sessions: [{ start: "2031-03-19T19:00", end: null }] },
      { ticketUrl: "javascript:alert(1)" },
      { title: "X", termsVersion: "2020-01-01" },
    ];
    for (const changes of invalid) {
      await expect(request({ ...changes, ...(changes.title && { flyer: image() }) }), JSON.stringify(changes)).rejects.toThrow(InvalidSubmission);
    }
    expect(await queue()).toEqual([]);
    expect(imageStore.storedCount()).toBe(0);
  });

  it("can be refused with a reason, but not approved as a new Event or for another one", async () => {
    const { city, curator, producerId, imageStore, publish, request, event, queue, submissions } = await setUp();
    const another = await publish("Outro Evento");
    await request({ title: "X" });
    const [{ id }] = await queue();
    const review = { supabase: curator, imageStore, id };
    await expect(approveAsUpdate({ ...review, city: city.slug, eventId: another, changes: { title: "X" } })).rejects.toThrow();
    await expect(
      approveDraft({
        ...review,
        input: {
          city: city.slug,
          title: "X",
          format: "Show",
          categories: ["Música"],
          venue: { type: "text", text: "X" },
          sessions: [{ start: "2031-03-25T19:00" }],
          producers: [{ type: "saved", id: producerId }],
        },
      }),
    ).rejects.toThrow();
    expect(await queue()).toHaveLength(1);

    await rejectDraft({ ...review, reason: "O título não mudou no flyer." });
    expect(await submissions()).toMatchObject([{ status: "rejected", isChange: true, reason: "O título não mudou no flyer." }]);
    expect((await event())!.title).toBe("Coco na Calçada");
  });

  it("start from a list of the Events to come and of those waiting for a new date", async () => {
    const { account, publish } = await setUp();
    await publish("Encerrado", "2031-03-10T22:00:00Z");
    await publish("Adiado", "2031-03-11T22:00:00Z", { status: "postponed" });
    await publish("Amanhã", "2031-03-21T22:00:00Z");

    const titles = async (supabase: typeof account) => (await listOwnEvents({ supabase, admin, clock })).map(({ title }) => title);
    expect(await titles(account)).toEqual(["Adiado", "Amanhã", "Coco na Calçada"]);
    const { supabase: outsider } = await signedInMember(admin, { cities: [await createCity(admin)] });
    expect(await titles(outsider)).toEqual([]);
  });
});
