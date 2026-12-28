import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createCity as createTestCity, createEvent } from "@/testing/test-agenda";
import { signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { createCity, getCity, InvalidCity, listPublicCities, suggestCity, updateCity, type CityInput } from "./cities";
import { PermissionDenied } from "./create-event";
import { getAgenda } from "./get-agenda";
import { systemClock } from "@/lib/clock";

const service = testSupabase();
const cityInput = (changes: Partial<CityInput> = {}): CityInput => ({
  slug: `city-${randomUUID()}`,
  name: "Manaus",
  timeZone: "America/Manaus",
  center: { latitude: -3.1, longitude: -60.02 },
  isListed: false,
  ...changes,
});

describe("cities", () => {
  it("the Admin creates a City, whose agenda works at once, and offers it to the public later", async () => {
    const { supabase } = await signedInMember(service, { role: "admin" });
    const input = cityInput();
    await createCity({ supabase, input });

    const city = await getCity({ supabase, slug: input.slug });
    expect(city).toEqual({ id: expect.any(Number), ...input });
    const agenda = await getAgenda({ supabase: service, clock: systemClock, city: input.slug });
    expect(agenda).toMatchObject({ city: { name: "Manaus", timeZone: "America/Manaus" }, sessions: [] });
    const isPublic = async () =>
      (await listPublicCities({ supabase: service })).some(({ slug }) => slug === input.slug);
    expect(await isPublic()).toBe(false);

    await updateCity({ supabase, id: city!.id, input: { ...input, isListed: true } });
    expect(await isPublic()).toBe(true);
    await updateCity({ supabase, id: city!.id, input });
  });

  it.each([
    ["an address of the app", { slug: "curadoria" }],
    ["an address with other characters", { slug: "São Paulo" }],
    ["an unknown time zone", { timeZone: "Mars/Olympus" }],
    ["no name", { name: " " }],
    ["impossible coordinates", { center: { latitude: -95, longitude: 0 } }],
  ])("refuses %s", async (_, changes) => {
    const { supabase } = await signedInMember(service, { role: "admin" });
    await expect(createCity({ supabase, input: cityInput(changes) })).rejects.toThrow(InvalidCity);
  });

  it("refuses an address already taken", async () => {
    const { supabase } = await signedInMember(service, { role: "admin" });
    const { slug } = await createTestCity(service);
    await expect(createCity({ supabase, input: cityInput({ slug }) })).rejects.toThrow("Já existe uma Cidade");
  });

  it("keeps the address and the time zone of a City with Events, while the rest changes", async () => {
    const { supabase } = await signedInMember(service, { role: "admin" });
    const testCity = await createTestCity(service);
    const { slug } = testCity;
    await createEvent(service, { city: testCity, title: "Show", sessions: [{ start: "2034-01-01T20:00:00Z", venue: "X" }] });
    const { id, ...input } = (await getCity({ supabase, slug }))!;

    await expect(updateCity({ supabase, id, input: { ...input, slug: `${slug}-2` } })).rejects.toThrow(InvalidCity);
    await expect(updateCity({ supabase, id, input: { ...input, timeZone: "America/Manaus" } })).rejects.toThrow(InvalidCity);
    await updateCity({ supabase, id, input: { ...input, name: "Outro nome" } });
    expect((await getCity({ supabase, slug }))?.name).toBe("Outro nome");
  });

  it("the Curator neither creates nor changes Cities, not even their own", async () => {
    const own = await createTestCity(service);
    const { supabase } = await signedInMember(service, { cities: [own] });
    const { id, ...input } = (await getCity({ supabase, slug: own.slug }))!;

    await expect(createCity({ supabase, input: cityInput() })).rejects.toThrow(PermissionDenied);
    await expect(updateCity({ supabase, id, input: { ...input, name: "X" } })).rejects.toThrow(PermissionDenied);
  });
});

describe("suggestCity", () => {
  const natal = { slug: "natal", name: "Natal", center: { latitude: -5.79, longitude: -35.21 } };
  const recife = { slug: "recife", name: "Recife", center: { latitude: -8.05, longitude: -34.9 } };
  const noCenter = { slug: "x", name: "X", center: null };

  it.each([
    ["Parnamirim", { latitude: -5.92, longitude: -35.26 }, natal],
    ["João Pessoa, closer to Recife", { latitude: -7.12, longitude: -34.86 }, recife],
    ["São Paulo, far from all", { latitude: -23.55, longitude: -46.63 }, null],
    ["an unknown place", null, null],
  ])("from %s", (_, position, expected) => {
    expect(suggestCity([noCenter, natal, recife], position)).toBe(expected);
  });
});
