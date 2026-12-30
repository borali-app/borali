import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { fakeClock } from "@/testing/fake-clock";
import { fakePushSender } from "@/testing/fake-push-sender";
import { createCity, createEvent } from "@/testing/test-agenda";
import { testSupabase } from "@/testing/test-supabase";
import { syncPushSubscription } from "./push-subscriptions";
import { sendReminders } from "./reminders";

const supabase = testSupabase();

// The job goes through every subscription: each test has its own day, which no other test uses. 8:00 in Fortaleza.
let day = 0;
function nextDay() {
  const date = new Date(Date.UTC(2033, 0, 1 + 3 * day++)).toISOString().slice(0, 10);
  const next = new Date(Date.parse(date) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { date, next, at8: fakeClock(`${date}T11:00:00Z`) };
}

async function subscribe(city: { slug: string }, savedEvents: number[]) {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const keys = { p256dh: randomBytes(65).toString("base64url"), auth: randomBytes(16).toString("base64url") };
  await syncPushSubscription({
    supabase,
    clock: fakeClock("2032-12-01T12:00:00Z"),
    input: { endpoint, ...keys, city: city.slug, savedEvents, followedCategories: [] },
  });
  return endpoint;
}

const exists = async (endpoint: string) =>
  (await supabase.from("push_subscription").select("id").eq("endpoint", endpoint)).data!.length === 1;

describe("sendReminders", () => {
  it("reminds whoever saved an Event of today's next Session, once", async () => {
    const { date, next, at8 } = nextDay();
    const city = await createCity(supabase);
    const { id } = await createEvent(supabase, {
      city,
      title: "Sarau",
      sessions: [
        { start: `${date}T10:00:00Z`, venue: "Já começou" },
        { start: `${date}T22:30:00Z`, venue: { name: "Teatro", municipality: "Natal" } },
        { start: `${next}T01:00:00Z`, venue: "Segunda de hoje" },
      ],
    });
    const other = await createEvent(supabase, { city, title: "Outro", sessions: [{ start: `${date}T23:00:00Z`, venue: "X" }] });
    const [device, sameEvent] = [await subscribe(city, [id]), await subscribe(city, [id])];
    await subscribe(city, []);
    const sender = fakePushSender();

    // Two runs at once, as when the cron fires twice, and one more.
    const runs = await Promise.all([1, 2].map(() => sendReminders({ supabase, clock: at8, sender })));
    await sendReminders({ supabase, clock: fakeClock(`${date}T12:00:00Z`), sender });

    expect(runs.reduce((sum, { sent }) => sum + sent, 0)).toBe(2);
    expect(sender.sent.map(({ endpoint }) => endpoint).sort()).toEqual([device, sameEvent].sort());
    expect(sender.sent[0]).toMatchObject({
      message: {
        title: "Sarau",
        body: "Hoje, às 19:30 · Teatro, Natal",
        path: `/${city.slug}/eventos/${id}`,
        tag: `event-${id}`,
      },
      // Until the Session starts.
      ttlSeconds: 11.5 * 60 * 60,
    });
    expect(other.id).not.toBe(id);
  });

  it("reminds of a Session of today without a time", async () => {
    const { date, next, at8 } = nextDay();
    const city = await createCity(supabase);
    const today = await createEvent(supabase, { city, title: "Hoje", sessions: [{ start: `${date}T03:00:00Z`, venue: "X" }] });
    const tomorrow = await createEvent(supabase, { city, title: "Amanhã", sessions: [{ start: `${next}T03:00:00Z`, venue: "X" }] });
    await subscribe(city, [today.id, tomorrow.id]);
    const sender = fakePushSender();

    await sendReminders({ supabase, clock: at8, sender });

    expect(sender.sent).toMatchObject([
      // Until the day ends.
      { message: { title: "Hoje", body: "Hoje, horário não informado · X" }, ttlSeconds: 16 * 60 * 60 },
    ]);
  });

  it("waits for 8:00 in each City's time zone", async () => {
    const { date, at8 } = nextDay();
    const city = await createCity(supabase);
    await supabase.from("city").update({ time_zone: "America/Manaus" }).eq("slug", city.slug);
    const { id } = await createEvent(supabase, { city, title: "Boi", sessions: [{ start: `${date}T23:00:00Z`, venue: "X" }] });
    const device = await subscribe(city, [id]);
    const sender = fakePushSender();

    await sendReminders({ supabase, clock: at8, sender });
    expect(sender.sent).toEqual([]);
    await sendReminders({ supabase, clock: fakeClock(`${date}T12:00:00Z`), sender });
    expect(sender.sent).toMatchObject([{ endpoint: device, message: { body: "Hoje, às 19:00 · X" } }]);
  });

  it("moves along with the Session", async () => {
    const { date, next, at8 } = nextDay();
    const city = await createCity(supabase);
    const { id } = await createEvent(supabase, { city, title: "Show", sessions: [{ start: `${date}T23:00:00Z`, venue: "Ribeira" }] });
    await subscribe(city, [id]);
    // Not through editEvent: the change notices, tested in parallel, would take the recorded change.
    const moved = new Date(Date.parse(`${next}T21:00:00Z`) + 3 * 60 * 60 * 1000).toISOString();
    expect((await supabase.from("session").update({ starts_at: moved }).eq("event_id", id)).error).toBeNull();
    const sender = fakePushSender();

    await sendReminders({ supabase, clock: at8, sender });
    expect(sender.sent).toEqual([]);
    await sendReminders({ supabase, clock: fakeClock(`${next}T11:00:00Z`), sender });
    expect(sender.sent.map(({ message }) => message.body)).toEqual(["Hoje, às 21:00 · Ribeira"]);
  });

  it("goes by the day in the City's time zone", async () => {
    const { date, next, at8 } = nextDay();
    const city = await createCity(supabase);
    // 23:59 of today and 0:00 of tomorrow in Fortaleza.
    const today = await createEvent(supabase, { city, title: "Hoje", sessions: [{ start: `${next}T02:59:00Z`, venue: "X" }] });
    const tomorrow = await createEvent(supabase, { city, title: "Amanhã", sessions: [{ start: `${next}T03:00:00Z`, venue: "X" }] });
    await subscribe(city, [today.id, tomorrow.id]);
    const sender = fakePushSender();

    await sendReminders({ supabase, clock: at8, sender });
    expect(sender.sent.map(({ message }) => message.title)).toEqual(["Hoje"]);

    await sendReminders({ supabase, clock: fakeClock(`${next}T02:00:00Z`), sender });
    expect(sender.sent).toHaveLength(1);
    expect(date < next).toBe(true);
  });

  it("does not remind of an Event cancelled, postponed or taken down", async () => {
    const { date, at8 } = nextDay();
    const city = await createCity(supabase);
    const sessions = [{ start: `${date}T23:00:00Z`, venue: "X" }];
    const events = [
      await createEvent(supabase, { city, title: "Cancelado", status: "cancelled", sessions }),
      await createEvent(supabase, { city, title: "Adiado", status: "postponed", sessions }),
      await createEvent(supabase, { city, title: "Fora do ar", sessions }),
    ];
    await supabase.from("event").update({ unpublished_at: "2032-12-01T00:00:00Z" }).eq("id", events[2].id);
    await subscribe(city, events.map(({ id }) => id));
    const sender = fakePushSender();

    expect(await sendReminders({ supabase, clock: at8, sender })).toEqual({ sent: 0, expired: 0, failed: 0 });
    expect(sender.sent).toEqual([]);
  });

  it("deletes the expired subscriptions and tries again only those that failed", async () => {
    const { date, at8 } = nextDay();
    const city = await createCity(supabase);
    const { id } = await createEvent(supabase, { city, title: "Show", sessions: [{ start: `${date}T23:00:00Z`, venue: "X" }] });
    const [fine, gone, failing] = [await subscribe(city, [id]), await subscribe(city, [id]), await subscribe(city, [id])];
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const first = fakePushSender({ [gone]: "expired", [failing]: "failure" });
    expect(await sendReminders({ supabase, clock: at8, sender: first })).toEqual({ sent: 1, expired: 1, failed: 1 });
    expect(first.sent.map(({ endpoint }) => endpoint)).toEqual([fine]);
    expect([await exists(fine), await exists(gone), await exists(failing)]).toEqual([true, false, true]);
    expect(JSON.stringify(log.mock.calls)).not.toContain(failing);
    log.mockRestore();

    const second = fakePushSender();
    expect(await sendReminders({ supabase, clock: at8, sender: second })).toEqual({ sent: 1, expired: 0, failed: 0 });
    expect(second.sent.map(({ endpoint }) => endpoint)).toEqual([failing]);
  });

  it("goes past one batch", async () => {
    const { date, at8 } = nextDay();
    const city = await createCity(supabase);
    const { id } = await createEvent(supabase, { city, title: "Lotado", sessions: [{ start: `${date}T23:00:00Z`, venue: "X" }] });
    const { data: devices } = await supabase
      .from("push_subscription")
      .insert(
        Array.from({ length: 230 }, () => ({
          endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
          p256dh: "x",
          auth: "x",
          city_id: city.id,
          created_at: "2032-12-01",
          last_active_at: "2032-12-01",
        })),
      )
      .select("id");
    await supabase.from("push_subscription_event").insert(devices!.map((device) => ({ subscription_id: device.id, event_id: id })));
    const sender = fakePushSender();

    expect(await sendReminders({ supabase, clock: at8, sender })).toEqual({ sent: 230, expired: 0, failed: 0 });
    expect(new Set(sender.sent.map(({ endpoint }) => endpoint)).size).toBe(230);
  });
});
