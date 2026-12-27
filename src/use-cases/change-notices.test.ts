import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { systemClock } from "@/lib/clock";
import { fakeClock } from "@/testing/fake-clock";
import { fakeImageStore } from "@/testing/fake-image-store";
import { fakePushSender } from "@/testing/fake-push-sender";
import { createCity, createEvent } from "@/testing/test-agenda";
import { signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { sendChangeNotices } from "./change-notices";
import { editEvent, setEventPublished, type EventEdit } from "./curated-events";
import { syncPushSubscription } from "./push-subscriptions";
import { changeRecurrence } from "./recurrence";

const admin = testSupabase();
// The changes are dated by the database, so the clock is the real one and the Sessions are far ahead.
const clock = systemClock;
let year = 2035;

async function subscribe(city: { slug: string }, savedEvents: number[]) {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const keys = { p256dh: randomBytes(65).toString("base64url"), auth: randomBytes(16).toString("base64url") };
  await syncPushSubscription({
    supabase: admin,
    clock,
    input: { endpoint, ...keys, city: city.slug, savedEvents, followedCategories: [] },
  });
  return endpoint;
}

/** An Event on March 10 and 11, at 20:00, already saved by a device. */
async function setUp() {
  const y = year++;
  const city = await createCity(admin);
  const { supabase } = await signedInMember(admin, { cities: [city] });
  const { id } = await createEvent(admin, {
    city,
    title: "Show",
    sessions: [
      { start: `${y}-03-10T23:00:00Z`, venue: "Ribeira" },
      { start: `${y}-03-11T23:00:00Z`, venue: "Ribeira" },
    ],
  });
  const device = await subscribe(city, [id]);
  const edit = (changes: EventEdit) => editEvent({ supabase, imageStore: fakeImageStore(), id, changes });
  const notify = async (sender = fakePushSender()) => {
    await sendChangeNotices({ supabase: admin, clock, sender });
    return sender.sent.map(({ message }) => message.body);
  };
  return { y, city, supabase, id, device, edit, notify };
}

describe("sendChangeNotices", () => {
  it("tells whoever saved the Event of each change of Status, once", async () => {
    const { city, id, device, edit } = await setUp();
    await subscribe(city, []);
    const sender = fakePushSender();
    const notify = () => sendChangeNotices({ supabase: admin, clock, sender });

    await edit({ status: "postponed" });
    // Two runs at once, as when two Curators save together, and one more.
    await Promise.all([notify(), notify()]);
    await notify();
    expect(sender.sent).toEqual([
      {
        endpoint: device,
        message: {
          title: "Show",
          body: "Este Evento foi adiado. A nova data ainda não foi confirmada.",
          path: `/${city.slug}/eventos/${id}`,
          tag: `event-${id}`,
        },
        ttlSeconds: 3 * 24 * 60 * 60,
      },
    ]);

    await edit({ status: "confirmed" });
    await notify();
    await edit({ status: "cancelled" });
    await notify();
    expect(sender.sent.slice(1).map(({ message }) => message.body)).toEqual([
      expect.stringMatching(/^Este Evento está confirmado de novo\. Próxima Sessão: .*10 de mar\., 20:00 · Ribeira$/),
      "Este Evento foi cancelado.",
    ]);
  });

  it("tells what changed in the coming Sessions", async () => {
    const { y, edit, notify } = await setUp();

    await edit({ sessions: [{ start: `${y}-03-10T21:30` }, { start: `${y}-03-11T20:00` }] });
    expect(await notify()).toEqual([
      expect.stringMatching(/^Mudou de data ou horário\. Próxima Sessão: .*10 de mar\., 21:30 · Ribeira$/),
    ]);

    await edit({ sessions: [{ start: `${y}-03-11T20:00` }] });
    expect(await notify()).toEqual([
      expect.stringMatching(/^A Sessão de .*10 de mar\., 21:30 não vai mais acontecer\. Próxima Sessão: .*11 de mar\./),
    ]);

    await edit({ venue: { type: "text", text: "Teatro" } });
    expect(await notify()).toEqual([expect.stringMatching(/^Mudou de Local\. Próxima Sessão: .* · Teatro$/)]);

    await edit({ sessions: [{ start: `${y}-03-12T20:00` }], venue: { type: "text", text: "Praça" }, status: "postponed" });
    expect(await notify()).toEqual(["Este Evento foi adiado. A nova data ainda não foi confirmada."]);
  });

  it("tells when a Recurrence is paused", async () => {
    const { y, id, supabase, notify } = await setUp();
    const change = (changes: Parameters<typeof changeRecurrence>[0]["changes"]) =>
      changeRecurrence({ supabase, clock: fakeClock(`${y}-03-01T12:00:00Z`), id, changes });
    await change({ rule: { frequency: "weekly", start: `${y}-03-15T20:00`, end: null, until: `${y}-03-31` } });
    // More dates change nobody's plans.
    expect(await notify()).toEqual([]);

    await change({ paused: true });
    expect(await notify()).toEqual([expect.stringMatching(/^3 Sessões não vão mais acontecer\. Próxima Sessão: .*10 de mar\./)]);
  });

  it("says nothing of what changes nobody's plans", async () => {
    const { y, edit, notify, supabase, id } = await setUp();
    const both = [{ start: `${y}-03-10T20:00` }, { start: `${y}-03-11T20:00` }];

    await edit({ title: "Show!", sessions: [{ ...both[0], end: `${y}-03-10T22:00` }, both[1], { start: `${y}-03-12T20:00` }] });
    expect(await notify()).toEqual([]);

    // A mistake undone before anyone was told.
    await edit({ status: "cancelled" });
    await edit({ status: "confirmed" });
    expect(await notify()).toEqual([]);

    // Taken down, it has no page to open.
    await setEventPublished({ supabase, clock, id, published: false });
    await edit({ status: "cancelled" });
    expect(await notify()).toEqual([]);
  });

  it("says nothing of an Event that is over", async () => {
    const { city, supabase } = await setUp();
    const { id } = await createEvent(admin, { city, title: "Passado", sessions: [{ start: "2020-03-10T23:00:00Z", venue: "X" }] });
    await subscribe(city, [id]);
    await editEvent({ supabase, imageStore: fakeImageStore(), id, changes: { status: "cancelled" } });
    const sender = fakePushSender();

    expect(await sendChangeNotices({ supabase: admin, clock, sender })).toEqual({ sent: 0, expired: 0, failed: 0 });
  });

  it("does not tell whoever saved the Event after the change, nor of old changes", async () => {
    const { city, id, device, edit } = await setUp();
    await edit({ status: "postponed" });
    const later = await subscribe(city, [id]);
    const tomorrow = fakeClock(new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString());
    const sender = fakePushSender();

    await sendChangeNotices({ supabase: admin, clock: tomorrow, sender });
    expect(sender.sent).toEqual([]);
    await sendChangeNotices({ supabase: admin, clock, sender });
    expect(sender.sent.map(({ endpoint }) => endpoint)).toEqual([device]);

    await edit({ status: "cancelled" });
    await sendChangeNotices({ supabase: admin, clock, sender });
    expect(sender.sent.slice(1).map(({ endpoint }) => endpoint).sort()).toEqual([device, later].sort());
  });

  it("tries again what failed, with everything that changed since", async () => {
    const { device, edit, notify, y } = await setUp();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await edit({ status: "postponed" });
    expect(await notify(fakePushSender({ [device]: "failure" }))).toEqual([]);
    log.mockRestore();

    await edit({ status: "confirmed", sessions: [{ start: `${y}-04-20T20:00` }] });
    expect(await notify()).toEqual([
      expect.stringMatching(/^Mudou de data ou horário\. Próxima Sessão: .*20 de abr\., 20:00 · Ribeira$/),
    ]);
    expect(await notify()).toEqual([]);
  });
});
