import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createCity } from "@/testing/test-agenda";
import { signedInMember } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { PermissionDenied } from "./create-event";
import { addTerm, InvalidTerm, listTerms, removeTerm, renameTerm, type Vocabulary } from "./vocabulary";

const service = testSupabase();
const run = `Teste ${randomUUID().slice(0, 8)}`;
const byName = async (list: Vocabulary, name: string) =>
  (await listTerms({ supabase: service, list })).find((term) => term.name === name);

// These lists are shared by every City.
afterAll(async () => {
  for (const table of ["category", "format"]) await service.from(table).delete().like("name", `${run}%`);
});

describe("vocabulary", () => {
  it.each(["category", "format"] as const)("the Admin adds, renames and removes a %s", async (kind) => {
    const { supabase } = await signedInMember(service, { role: "admin" });
    const list = { kind };
    await addTerm({ supabase, list, name: ` ${run} A ` });
    const { id } = (await byName(list, `${run} A`))!;
    await expect(addTerm({ supabase, list, name: `${run} a` })).rejects.toThrow("já está na lista");
    await expect(addTerm({ supabase, list, name: " " })).rejects.toThrow(InvalidTerm);

    await renameTerm({ supabase, list, id, name: `${run} B` });
    expect((await byName(list, `${run} B`))?.id).toBe(id);
    await removeTerm({ supabase, list, id });
    expect(await byName(list, `${run} B`)).toBeUndefined();
  });

  it("each City has its own Regions, and one in use stays", async () => {
    const { supabase } = await signedInMember(service, { role: "admin" });
    const [city, other] = [await createCity(service), await createCity(service)];
    const { data } = await service.from("city").select("id, slug").in("slug", [city.slug, other.slug]);
    const listOf = ({ slug }: { slug: string }) =>
      ({ kind: "region", cityId: data!.find((row) => row.slug === slug)!.id as number }) as const;
    const list = listOf(city);
    await addTerm({ supabase, list, name: "Centro" });
    expect(await listTerms({ supabase, list: listOf(other) })).toEqual([]);
    await addTerm({ supabase, list: listOf(other), name: "Centro" });

    const { id } = (await byName(list, "Centro"))!;
    const { error } = await service
      .from("venue")
      .insert({ city_id: list.cityId, region_id: id, name: "Teatro", municipality: "Natal" });
    expect(error).toBeNull();
    await expect(removeTerm({ supabase, list, id })).rejects.toThrow("Está em uso");
  });

  it("the Curator changes none of the lists", async () => {
    const city = await createCity(service);
    const { supabase } = await signedInMember(service, { cities: [city] });
    const { data } = await service.from("city").select("id").eq("slug", city.slug).single();
    for (const list of [{ kind: "category" }, { kind: "format" }, { kind: "region", cityId: data!.id }] as Vocabulary[]) {
      const name = `${run} ${list.kind}`;
      await expect(addTerm({ supabase, list, name })).rejects.toThrow(PermissionDenied);
      await addTerm({ supabase: service, list, name });
      const { id } = (await byName(list, name))!;
      await expect(renameTerm({ supabase, list, id, name: "X" })).rejects.toThrow(PermissionDenied);
      await expect(removeTerm({ supabase, list, id })).rejects.toThrow(PermissionDenied);
    }
  });
});
