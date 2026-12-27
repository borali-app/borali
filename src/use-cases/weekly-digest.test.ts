import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { readFilters } from "@/app/[city]/read-filters";
import { fakeClock } from "@/testing/fake-clock";
import { fakePushSender } from "@/testing/fake-push-sender";
import { createCity, createEvent } from "@/testing/test-agenda";
import { testSupabase } from "@/testing/test-supabase";
import { getAgenda } from "./get-agenda";
import { syncPushSubscription } from "./push-subscriptions";
import { sendWeeklyDigests } from "./weekly-digest";

const supabase = testSupabase();

// The job goes through every subscription: each test has its own week, which no other test uses.
let week = 0;
function nextWeek() {
  // 2034-01-05 is a Thursday.
  const thursday = Date.UTC(2034, 0, 5) + 7 * week++ * 24 * 60 * 60 * 1000;
  /** An instant given by the days after Thursday and the time in Fortaleza (UTC-3). */
  const at = (days: number, time: string) => {
    const [hours, minutes] = time.split(":").map(Number);
    return new Date(thursday + ((days * 24 + hours + 3) * 60 + minutes) * 60_000).toISOString();
  };
  return { at, at18: fakeClock(at(0, "18:00")) };
}

async function subscribe(city: { slug: string }, followed: string[]) {
  const { data } = await supabase.from("category").select("id").in("name", followed);
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const keys = { p256dh: randomBytes(65).toString("base64url"), auth: randomBytes(16).toString("base64url") };
  await syncPushSubscription({
    supabase,
    clock: fakeClock("2033-12-01T12:00:00Z"),
    input: { endpoint, ...keys, city: city.slug, savedEvents: [], followedCategories: data!.map(({ id }) => id) },
  });
  return endpoint;
}

const session = (start: string, end?: string) => [{ start, end, venue: "X" }];

describe("sendWeeklyDigests", () => {
  it("sends each device the weekend's Events in the Categories it follows, once", async () => {
    const { at, at18 } = nextWeek();
    const city = await createCity(supabase);
    const event = (title: string, categories: string[], start: string) =>
      createEvent(supabase, { city, title, categories, sessions: session(start) });
    await event("Domingo", ["Teatro"], at(3, "23:59"));
    // In both Categories, but only once.
    await event("Sexta", ["Música", "Teatro"], at(1, "00:00"));
    await event("Sábado", ["Música"], at(2, "20:00"));
    await event("Sábado tarde", ["Música"], at(2, "22:00"));
    await event("Dança", ["Dança"], at(2, "20:00"));
    const both = await subscribe(city, ["Música", "Teatro"]);
    const theatre = await subscribe(city, ["Teatro"]);
    await subscribe(city, ["Circo"]);
    await subscribe(city, []);
    await subscribe(await createCity(supabase), ["Música"]);
    const sender = fakePushSender();

    const runs = await Promise.all([1, 2].map(() => sendWeeklyDigests({ supabase, clock: at18, sender })));
    await sendWeeklyDigests({ supabase, clock: fakeClock(at(0, "19:30")), sender });

    expect(runs.reduce((sum, { sent }) => sum + sent, 0)).toBe(2);
    expect(sender.sent).toHaveLength(2);
    const messageTo = (device: string) => sender.sent.find(({ endpoint }) => endpoint === device)!.message;
    expect(messageTo(both)).toEqual({
      title: "Fim de semana em Cidade de teste",
      body: "Sexta, Sábado, Sábado tarde e mais 1 Evento",
      path: `/${city.slug}?quando=fim-de-semana&categoria=musica&categoria=teatro`,
      tag: "weekly-digest",
    });
    expect(messageTo(theatre).body).toBe("Sexta e Domingo");
  });

  it("counts the same Events as the agenda it opens", async () => {
    const { at, at18 } = nextWeek();
    const city = await createCity(supabase);
    const event = (title: string, start: string, end?: string) =>
      createEvent(supabase, { city, title, categories: ["Artes plásticas"], sessions: session(start, end) });
    // Within the week, not to show up in the other tests' weekends.
    await event("Exposição", at(-3, "09:00"), at(3, "18:00"));
    await event("Festa de quinta", at(0, "22:00"), at(1, "02:00"));
    await event("Segunda", at(4, "00:00"));
    await event("Domingo", at(3, "10:00"));
    await subscribe(city, ["Artes plásticas"]);
    const sender = fakePushSender();

    await sendWeeklyDigests({ supabase, clock: at18, sender });

    expect(sender.sent.map(({ message }) => message.body)).toEqual(["Exposição e Domingo"]);
    const query = new URL(sender.sent[0].message.path, "https://borali.exemplo").searchParams;
    const filters = readFilters(
      { quando: query.getAll("quando"), categoria: query.getAll("categoria") },
      { categories: ["Artes plásticas", "Artesanato"], regions: [] },
    );
    const agenda = await getAgenda({ supabase, clock: at18, city: city.slug, filters });
    expect(agenda!.sessions.map(({ event }) => event.title)).toEqual(["Exposição", "Domingo"]);
  });

  it("waits for Thursday at 18:00 in the City's time zone", async () => {
    const { at } = nextWeek();
    const city = await createCity(supabase);
    const { data: west } = await supabase
      .from("city")
      .insert({ slug: `city-${randomUUID()}`, name: "Rio Branco", time_zone: "America/Rio_Branco" })
      .select("id, slug")
      .single();
    for (const place of [city, west!]) {
      await createEvent(supabase, { city: place, title: "Show", sessions: session(at(2, "20:00")) });
      await subscribe(place, ["Música"]);
    }
    const sender = fakePushSender();
    const sentAt = async (days: number, time: string) => {
      const before = sender.sent.length;
      await sendWeeklyDigests({ supabase, clock: fakeClock(at(days, time)), sender });
      return sender.sent.slice(before).map(({ message }) => message.title);
    };

    expect(await sentAt(-1, "18:00")).toEqual([]);
    expect(await sentAt(0, "17:59")).toEqual([]);
    expect(await sentAt(0, "18:00")).toEqual(["Fim de semana em Cidade de teste"]);
    // Two hours behind Fortaleza.
    expect(await sentAt(0, "19:59")).toEqual([]);
    expect(await sentAt(0, "20:00")).toEqual(["Fim de semana em Rio Branco"]);
  });

  it("leaves out Events cancelled, postponed or taken down, and tries again only what failed", async () => {
    const { at, at18 } = nextWeek();
    const city = await createCity(supabase);
    const sessions = session(at(2, "20:00"));
    await createEvent(supabase, { city, title: "Cancelado", status: "cancelled", sessions });
    await createEvent(supabase, { city, title: "Adiado", status: "postponed", sessions });
    const { id } = await createEvent(supabase, { city, title: "Fora do ar", sessions });
    await supabase.from("event").update({ unpublished_at: "2033-12-01T00:00:00Z" }).eq("id", id);
    const [fine, failing] = [await subscribe(city, ["Música"]), await subscribe(city, ["Música"])];
    const nothing = fakePushSender();
    expect(await sendWeeklyDigests({ supabase, clock: at18, sender: nothing })).toEqual({ sent: 0, expired: 0, failed: 0 });

    await createEvent(supabase, { city, title: "Confirmado", sessions });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const first = fakePushSender({ [failing]: "failure" });
    expect(await sendWeeklyDigests({ supabase, clock: at18, sender: first })).toEqual({ sent: 1, expired: 0, failed: 1 });
    log.mockRestore();
    expect(first.sent).toEqual([expect.objectContaining({ endpoint: fine, message: expect.objectContaining({ body: "Confirmado" }) })]);

    const second = fakePushSender();
    await sendWeeklyDigests({ supabase, clock: at18, sender: second });
    expect(second.sent.map(({ endpoint }) => endpoint)).toEqual([failing]);
  });
});
