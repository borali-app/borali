import { describe, expect, it } from "vitest";
import { fakeClock } from "@/testing/fake-clock";
import { createCity, createEvent } from "@/testing/test-agenda";
import { signedInMember, signInAs, testEmail } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import {
  approvePageRequest,
  countPageRequests,
  declinePageRequest,
  InvalidPageRequest,
  listPageRequests,
  PageRequestNotFound,
  removeOldPageRequests,
  requestPage,
  type PageRequestInput,
} from "./page-requests";
import { listOwnProducers, listProducerAccounts } from "./producer-accounts";
import { DuplicateProducer } from "./producers";

const service = testSupabase();
const clock = fakeClock("2031-03-10T12:00:00Z");
const signInUrl = "https://borali.test/entrar";

async function setUp() {
  const city = await createCity(service);
  const { supabase: curator } = await signedInMember(service, { cities: [city] });
  const email = testEmail();
  const ask = (input: Partial<PageRequestInput> = {}, at = clock) =>
    requestPage({
      supabase: service,
      clock: at,
      city: city.slug,
      input: { producerId: null, producerName: "Coco de Roda", personName: "Ana", email, social: "@coco", ...input },
    });
  const list = () => listPageRequests({ supabase: curator, city: city.slug });
  const approve = (id: number, producerId?: number) =>
    approvePageRequest({ supabase: curator, mailer: null, id, producerId, signInUrl });
  return { city, curator, email, ask, list, approve };
}

async function createProducer(city: { id: number }, name: string): Promise<number> {
  const { data, error } = await service.from("producer").insert({ city_id: city.id, name }).select("id").single();
  if (error) throw error;
  return data.id;
}

describe("page requests", () => {
  it("approving a new page creates it, lets the person in and tells them by email", async () => {
    const { city, curator, email, ask, list } = await setUp();
    await ask({ email: ` ${email.toUpperCase()} ` });
    const [request] = await list();
    expect(request).toMatchObject({ producer: null, producerName: "Coco de Roda", personName: "Ana", email, social: "@coco" });
    expect((await countPageRequests({ supabase: curator })).get(city.slug)).toBe(1);

    const sent: { to: string; text: string }[] = [];
    const mailer = { send: async (message: { to: string; text: string }) => void sent.push(message) };
    expect(await approvePageRequest({ supabase: curator, mailer, id: request.id, signInUrl })).toEqual({
      email,
      producerName: "Coco de Roda",
      notified: true,
    });
    expect(sent).toMatchObject([{ to: email, text: expect.stringContaining(signInUrl) }]);

    expect(await listOwnProducers({ supabase: await signInAs(email) })).toMatchObject([
      { name: "Coco de Roda", socials: ["@coco"], verified: false },
    ]);
    // Nothing else about the person is kept.
    expect(await list()).toEqual([]);
    await expect(approvePageRequest({ supabase: curator, mailer, id: request.id, signInUrl })).rejects.toThrow(
      PageRequestNotFound,
    );
  });

  it("gives access to a page that exists, even when the email fails", async () => {
    const { city, curator, email, ask, list, approve } = await setUp();
    const hidden = await createProducer(city, "Sem Evento");
    await expect(ask({ producerId: hidden })).rejects.toThrow(InvalidPageRequest);

    const { id: event } = await createEvent(service, {
      city,
      title: "Roda",
      sessions: [{ start: "2031-03-25T23:00:00Z", venue: "Ribeira" }],
    });
    await service.from("event_producer").insert({ event_id: event, producer_id: hidden, city_id: city.id, position: 0 });
    await ask({ producerId: hidden, producerName: "ignored" });
    const [request] = await list();
    expect(request).toMatchObject({ producer: { id: hidden }, producerName: "Sem Evento" });
    const mailer = { send: () => Promise.reject(new Error("down")) };
    expect(await approvePageRequest({ supabase: curator, mailer, id: request.id, signInUrl })).toMatchObject({
      notified: false,
    });
    expect(await listProducerAccounts({ supabase: curator, producerId: hidden })).toEqual([email]);

    // A "new" page that already exists: the Curator points to it.
    await ask({ producerName: "sem evento" });
    const [again] = await list();
    await expect(approve(again.id)).rejects.toThrow(DuplicateProducer);
    await approve(again.id, hidden);
    expect(await listProducerAccounts({ supabase: curator, producerId: hidden })).toEqual([email]);
  });

  it("answers the same to whoever already asked or has an account", async () => {
    const { ask, list, approve, curator } = await setUp();
    await ask();
    await ask({ personName: "Outra", producerName: "COCO DE RODA" });
    expect(await list()).toMatchObject([{ personName: "Ana" }]);

    await declinePageRequest({ supabase: curator, clock, id: (await list())[0].id });
    await ask();
    expect(await list()).toMatchObject([{ isDeclined: true }]);

    // Declined by mistake.
    await approve((await list())[0].id);
    await ask();
    expect(await list()).toHaveLength(1);
  });

  it("refuses incomplete or strange data", async () => {
    const { ask, list } = await setUp();
    for (const input of [
      { producerName: " " },
      { personName: "" },
      { email: "ana" },
      { social: "" },
      { social: "javascript:alert(1)" },
      { producerName: "x".repeat(121) },
    ]) {
      await expect(ask(input), JSON.stringify(input)).rejects.toThrow(InvalidPageRequest);
    }
    expect(await list()).toEqual([]);
  });

  it("only a Curator of the City sees and decides", async () => {
    const { city, email, ask, list } = await setUp();
    await ask();
    const [{ id }] = await list();
    const other = await createCity(service);
    const { supabase: outsider } = await signedInMember(service, { cities: [other] });
    const foreign = await createProducer(other, "De fora");
    const producerEmail = testEmail();
    await service.from("producer_account").insert({ producer_id: await createProducer(city, "Conta"), email: producerEmail });
    for (const supabase of [outsider, await signInAs(producerEmail)]) {
      expect(await listPageRequests({ supabase, city: city.slug })).toEqual([]);
      await expect(declinePageRequest({ supabase, clock, id })).rejects.toThrow(PageRequestNotFound);
      await expect(
        approvePageRequest({ supabase, mailer: null, id, producerId: foreign, signInUrl }),
      ).rejects.toThrow(PageRequestNotFound);
      expect((await supabase.from("page_request").insert({ city_id: city.id })).error?.code).toBe("42501");
    }

    // Not even a Curator of both gives access across Cities.
    const { supabase: both } = await signedInMember(service, { cities: [city, other] });
    await expect(
      approvePageRequest({ supabase: both, mailer: null, id, producerId: foreign, signInUrl }),
    ).rejects.toThrow(PageRequestNotFound);
    expect(await list()).toMatchObject([{ email, isDeclined: false }]);
  });

  it("deletes what was declined 30 days ago and what nobody answered in 90", async () => {
    const { curator, ask, list } = await setUp();
    // In the past: the removal reaches every City, and other tests use later dates.
    const at = (date: string) => fakeClock(`${date}T12:00:00Z`);
    await ask({ producerName: "Parado" }, at("2020-01-01"));
    await ask({ producerName: "Recusado" }, at("2020-03-01"));
    await ask({ producerName: "Recente" }, at("2020-03-02"));
    const declined = (await list()).find(({ producerName }) => producerName === "Recusado")!;
    await declinePageRequest({ supabase: curator, clock: at("2020-03-05"), id: declined.id });

    const names = async () => (await list()).map(({ producerName }) => producerName);
    await removeOldPageRequests({ supabase: service, clock: at("2020-03-30") });
    expect(await names()).toEqual(["Parado", "Recente", "Recusado"]);
    await removeOldPageRequests({ supabase: service, clock: at("2020-04-05") });
    expect(await names()).toEqual(["Recente"]);
  });
});
