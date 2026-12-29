import { describe, expect, it } from "vitest";
import { createCity, createEvent as insertEvent } from "@/testing/test-agenda";
import { fakeClock } from "@/testing/fake-clock";
import { extractedDraft, fakeExtractor } from "@/testing/fake-extractor";
import { fakeImageStore, testFlyer } from "@/testing/fake-image-store";
import { anonymousSupabase, signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { createEvent, type EventInput } from "./create-event";
import { editEvent, setEventPublished } from "./curated-events";
import { extractDrafts } from "./extract-drafts";
import { getCuratedEvent } from "./get-event";
import {
  DuplicateProducer,
  getProducer,
  getProducerPage,
  InvalidProducer,
  listProducers,
  ProducerNotFound,
  updateProducer,
  type EventProducer,
} from "./producers";
import { registerPostByLink } from "./register-post";
import { approveAsUpdate, approveDraft, listReviewQueue } from "./review";

const admin = testSupabase();
const clock = fakeClock("2031-03-20T12:00:00Z");
const imageStore = fakeImageStore();
const coco: EventProducer = { type: "new", name: " Coco de Roda ", company: "Zambê Produções", socials: ["@coco"] };

async function setUp() {
  const city = await createCity(admin);
  const { supabase } = await signedInMember(admin, { cities: [city] });
  const create = (title: string, producer?: EventProducer | EventProducer[], start = "2031-03-25T20:00") =>
    createEvent({
      supabase,
      imageStore,
      input: {
        city: city.slug,
        title,
        format: "Show",
        categories: ["Música"],
        venue: { type: "text", text: "Ribeira" },
        sessions: [{ start }],
        producers: producer && [producer].flat(),
      } satisfies EventInput,
    });
  const producersOf = async (id: number) => (await getCuratedEvent({ supabase: admin, id }))!.producers;
  const producerOf = async (id: number) => (await producersOf(id))[0];
  return { city, supabase, create, producerOf, producersOf };
}

describe("an Event's Producer", () => {
  it("is created together with the Event and reused by the next ones", async () => {
    const { city, supabase, create, producerOf } = await setUp();

    const first = await create("Primeiro", coco);
    const [producer] = await listProducers({ supabase, city: city.slug });
    expect(producer).toEqual({
      id: expect.any(Number),
      verified: false, city: city.slug,
      name: "Coco de Roda",
      company: "Zambê Produções",
      socials: ["@coco"],
    });
    const second = await create("Segundo", { type: "saved", id: producer.id });

    const credit = { id: producer.id, name: "Coco de Roda", company: "Zambê Produções" };
    expect(await producerOf(first.id)).toEqual(credit);
    expect(await producerOf(second.id)).toEqual(credit);
    expect(await producerOf((await create("Sem Produtor")).id)).toBeUndefined();
  });

  it("does not repeat a name in the City, and a refusal saves nothing", async () => {
    const { city, supabase, create } = await setUp();
    const { id } = await create("Primeiro", coco);

    const again: EventProducer = { ...coco, name: "COCO DE RODA" };
    await expect(create("Repetido", again)).rejects.toThrow(DuplicateProducer);
    await expect(editEvent({ supabase, imageStore, id, changes: { title: "X", producers: [again] } })).rejects.toThrow(
      DuplicateProducer,
    );
    expect((await getCuratedEvent({ supabase, id }))!.title).toBe("Primeiro");
    expect(await listProducers({ supabase, city: city.slug })).toHaveLength(1);
    // The same name is free in another City.
    await (await setUp()).create("Outra Cidade", coco);

    // An Event that fails to be saved leaves no Producer behind.
    const failed = editEvent({
      supabase,
      imageStore,
      id,
      changes: { producers: [{ ...coco, name: "Novo" }], sessions: [{ start: "2031-03-25T20:00", end: "2031-03-25T19:00" }] },
    });
    await expect(failed).rejects.toBeTruthy();
    expect(await listProducers({ supabase, city: city.slug })).toHaveLength(1);
  });

  it("may be one of several, in the given order, each with the Event on their page", async () => {
    const { city, supabase, create, producerOf, producersOf } = await setUp();
    const boi: EventProducer = { type: "new", name: "Boi Calemba", company: null, socials: null };
    const { id: first } = await producerOf((await create("Só do Coco", coco)).id);

    const { id } = await create("Juntos", [boi, { type: "saved", id: first }, { type: "saved", id: first }]);

    expect((await producersOf(id)).map(({ name }) => name)).toEqual(["Boi Calemba", "Coco de Roda"]);
    const upcoming = async (producer: number) =>
      (await getProducerPage({ supabase: admin, clock, city: city.slug, id: producer }))?.upcoming.map(({ title }) => title);
    const [{ id: second }] = await producersOf(id);
    expect(await upcoming(first)).toEqual(expect.arrayContaining(["Só do Coco", "Juntos"]));
    expect(await upcoming(second)).toEqual(["Juntos"]);

    await editEvent({ supabase, imageStore, id, changes: { producers: [{ type: "saved", id: first }] } });
    expect((await producersOf(id)).map(({ name }) => name)).toEqual(["Coco de Roda"]);
    expect(await upcoming(second)).toBeUndefined();
  });

  it("is changed and taken away in the edit, and stays when not mentioned", async () => {
    const { supabase, create, producerOf } = await setUp();
    const { id } = await create("Show", coco);

    await editEvent({ supabase, imageStore, id, changes: { title: "Outro título" } });
    expect((await producerOf(id)).name).toBe("Coco de Roda");
    await editEvent({ supabase, imageStore, id, changes: { producers: [{ ...coco, name: "Boi Calemba" }] } });
    expect((await producerOf(id)).name).toBe("Boi Calemba");
    await editEvent({ supabase, imageStore, id, changes: { producers: [] } });
    expect(await producerOf(id)).toBeUndefined();
  });

  it("is chosen in the Review of a Draft, as a new Event or as an Update", async () => {
    const { city, supabase, producerOf } = await setUp();
    const link = `https://www.instagram.com/p/P${crypto.randomUUID().slice(0, 10)}/`;
    const post = await registerPostByLink({
      supabase,
      imageStore,
      input: { city: city.slug, link, profile: "agenda", images: [testFlyer] },
    });
    if (!("id" in post)) throw new Error("should register");
    const extractor = fakeExtractor({ drafts: [extractedDraft(), extractedDraft()] });
    await extractDrafts({ supabase, imageStore, extractor, clock, postId: post.id });
    const [first, second] = await listReviewQueue({ supabase, city: city.slug });

    const { id } = await approveDraft({
      supabase,
      imageStore,
      id: first.id,
      input: {
        city: city.slug,
        title: "Do post",
        format: "Show",
        categories: ["Música"],
        venue: { type: "text", text: "Ribeira" },
        sessions: [{ start: "2031-03-25T20:00" }],
        producers: [coco],
      },
    });
    expect((await producerOf(id)).name).toBe("Coco de Roda");

    const changes = { producers: [{ ...coco, name: "Boi Calemba" }] };
    await approveAsUpdate({ supabase, imageStore, city: city.slug, id: second.id, eventId: id, changes });
    expect((await producerOf(id)).name).toBe("Boi Calemba");
  });

  it("never comes from another City", async () => {
    const { create, supabase, city } = await setUp();
    const { id } = await create("Show", coco);
    const [producer] = await listProducers({ supabase, city: city.slug });
    const other = await setUp();

    await expect(other.create("Alheio", { type: "saved", id: producer.id })).rejects.toBeTruthy();
    expect(await getProducer({ supabase: other.supabase, id: producer.id })).toBeNull();
    const rename = { name: "X", company: null, socials: null };
    await expect(updateProducer({ supabase: other.supabase, id: producer.id, input: rename })).rejects.toThrow(
      ProducerNotFound,
    );
    const inserted = await other.supabase.from("producer").insert({ city_id: city.id, name: "Forjado" });
    expect(inserted.error).not.toBeNull();
    const linked = await other.supabase
      .from("event_producer")
      .insert({ event_id: id, producer_id: producer.id, city_id: other.city.id, position: 2 });
    expect(linked.error).not.toBeNull();
    const moved = await supabase.from("producer").update({ city_id: other.city.id }).eq("id", producer.id);
    expect(moved.error).not.toBeNull();
    expect((await anonymousSupabase().from("producer").select("id")).error).not.toBeNull();
    expect((await getCuratedEvent({ supabase, id }))!.producers[0].name).toBe("Coco de Roda");
  });
});

describe("updateProducer", () => {
  it("corrects the Producer for all its Events", async () => {
    const { city, supabase, create, producerOf } = await setUp();
    const { id } = await create("Show", coco);
    await create("Outro", { ...coco, name: "Boi Calemba" });
    const producer = await producerOf(id);

    const input = { name: "Coco Novo ", company: " ", socials: [] };
    expect(await updateProducer({ supabase, id: producer.id, input })).toEqual({ city: city.slug });

    expect(await getProducer({ supabase, id: producer.id })).toEqual({
      id: producer.id,
      verified: false, city: city.slug,
      name: "Coco Novo",
      company: null,
      socials: null,
    });
    expect((await producerOf(id)).name).toBe("Coco Novo");
    for (const name of [" ", "boi calemba"]) {
      await expect(updateProducer({ supabase, id: producer.id, input: { ...input, name } })).rejects.toThrow(
        InvalidProducer,
      );
    }
  });
});

describe("getProducerPage", () => {
  it("lists the next Events by date and the Past Events apart, without those taken down", async () => {
    const { city, supabase, create, producerOf } = await setUp();
    const far = await create("Longe", coco, "2031-04-25T20:00");
    const { id: producerId } = await producerOf(far.id);
    const saved: EventProducer = { type: "saved", id: producerId };
    const near = await create("Perto", saved);
    const old = await create("Antigo", saved, "2031-02-01T20:00");
    const older = await insertEvent(admin, {
      city,
      title: "Mais antigo",
      status: "cancelled",
      sessions: [{ start: "2031-01-01T23:00:00Z", venue: "Ribeira" }],
    });
    await admin
      .from("event_producer")
      .insert({ event_id: older.id, producer_id: producerId, city_id: city.id, position: 1 });
    const hidden = await create("Retirado", saved);
    await setEventPublished({ supabase, clock, id: hidden.id, published: false });
    await create("De outro", { ...coco, name: "Outro" });
    const page = (slug = city.slug) => getProducerPage({ supabase: admin, clock, city: slug, id: producerId });

    const producer = (await page())!;
    expect(producer).toMatchObject({ name: "Coco de Roda", company: "Zambê Produções", hasMorePast: false });
    expect(producer.upcoming).toEqual([
      { id: near.id, title: "Perto", status: "confirmed", session: new Date("2031-03-25T23:00:00Z"), isPaused: false },
      { id: far.id, title: "Longe", status: "confirmed", session: new Date("2031-04-25T23:00:00Z"), isPaused: false },
    ]);
    expect(producer.past.map(({ id, status }) => [id, status])).toEqual([
      [old.id, "confirmed"],
      [older.id, "cancelled"],
    ]);

    expect(await page((await createCity(admin)).slug)).toBeNull();
    for (const { id } of [far, near, old, older]) {
      await setEventPublished({ supabase, clock, id, published: false });
    }
    expect(await page()).toBeNull();
  });
});
