import { describe, expect, it, vi } from "vitest";
import { createCity, createEvent } from "@/testing/test-agenda";
import { fakeClock } from "@/testing/fake-clock";
import { fakeImageStore, testFlyer } from "@/testing/fake-image-store";
import { testSupabase } from "@/testing/test-supabase";
import { removePastEventImages } from "./past-events";

const admin = testSupabase();
// Long before any other test's data, since the cleanup looks at every City.
const clock = fakeClock("2020-03-20T12:00:00Z");

const eventOver = async (city: { id: number; slug: string }, title: string, fields: object = {}) =>
  createEvent(admin, { city, title, sessions: [{ start: "2020-03-10T20:00:00Z", venue: "Ribeira" }], ...fields });

async function imagesOf(id: number) {
  const { data } = await admin.from("event").select("image_url, layout_image_url").eq("id", id).single();
  return [data!.image_url, data!.layout_image_url];
}

describe("removePastEventImages", () => {
  it("deletes the images 7 days after the last Session, sparing files and Events still in use", async () => {
    const city = await createCity(admin);
    const imageStore = fakeImageStore();
    const publish = (name: string) => imageStore.publishImage(`${name}-${city.id}.webp`, testFlyer);
    const [flyer, layout, shared, recent, postponed] = await Promise.all(
      ["flyer", "layout", "shared", "recent", "postponed"].map(publish),
    );
    const old = await eventOver(city, "Antigo", { imageUrl: flyer });
    await admin.from("event").update({ layout_image_url: layout }).eq("id", old.id);
    const sharing = await eventOver(city, "Antigo com flyer dividido", { imageUrl: shared });
    const external = await eventOver(city, "Imagem de fora", { imageUrl: "https://exemplo.com/a.jpg" });
    const current = await eventOver(city, "Ainda vem", {
      imageUrl: shared,
      sessions: [{ start: "2020-03-25T20:00:00Z", venue: "Ribeira" }],
    });
    const lastWeek = await eventOver(city, "Encerrado há menos de 7 dias", {
      imageUrl: recent,
      sessions: [{ start: "2020-03-10T20:00:00Z", end: "2020-03-13T12:00:01Z", venue: "Ribeira" }],
    });
    const waiting = await eventOver(city, "Adiado", { imageUrl: postponed, status: "postponed" });
    const paused = await eventOver(city, "Programação pausada", { imageUrl: "https://exemplo.com/pausada.jpg" });
    await admin.from("recurrence").insert({
      event_id: paused.id,
      frequency: "weekly",
      start_day: "2020-03-10",
      start_time: "20:00",
      paused: true,
      venue_text: "Ribeira",
    });
    const deleted = vi.spyOn(imageStore, "deletePublishedImage");

    expect(await removePastEventImages({ supabase: admin, imageStore, clock })).toEqual({ cleaned: 3, failures: 0 });

    for (const { id } of [old, sharing, external]) expect(await imagesOf(id)).toEqual([null, null]);
    expect(await imagesOf(current.id)).toEqual([shared, null]);
    expect(await imagesOf(lastWeek.id)).toEqual([recent, null]);
    expect(await imagesOf(waiting.id)).toEqual([postponed, null]);
    expect(await imagesOf(paused.id)).toEqual(["https://exemplo.com/pausada.jpg", null]);
    expect(deleted.mock.calls.map(([name]) => name).sort()).toEqual([`flyer-${city.id}.webp`, `layout-${city.id}.webp`]);

    // Once the last Event using the shared file is over, it goes too; a failure leaves the link for the next run.
    const later = fakeClock("2020-04-10T12:00:00Z");
    deleted.mockRejectedValueOnce(new Error("storage is down"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await removePastEventImages({ supabase: admin, imageStore, clock: later })).toEqual({ cleaned: 1, failures: 1 });
    expect(await removePastEventImages({ supabase: admin, imageStore, clock: later })).toEqual({ cleaned: 1, failures: 0 });
    expect(imageStore.published).toEqual([`postponed-${city.id}.webp`]);
    expect(await removePastEventImages({ supabase: admin, imageStore, clock: later })).toEqual({ cleaned: 0, failures: 0 });
  });
});
