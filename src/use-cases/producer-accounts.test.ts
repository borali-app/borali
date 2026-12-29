import { expect, describe, it } from "vitest";
import { createCity } from "@/testing/test-agenda";
import { signedInMember, signInAs, testEmail } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { PermissionDenied } from "./create-event";
import { getMember } from "./members";
import {
  InvalidAccount,
  inviteProducerAccount,
  listOwnProducers,
  listProducerAccounts,
  removeProducerAccount,
} from "./producer-accounts";
import { getProducer, InvalidProducer, listProducers, ProducerNotFound, updateProducer } from "./producers";

const service = testSupabase();

async function createProducer(city: { id: number }, name: string): Promise<number> {
  const { data, error } = await service.from("producer").insert({ city_id: city.id, name }).select("id").single();
  if (error) throw error;
  return data.id;
}

async function setUp() {
  const city = await createCity(service);
  const { supabase: curator } = await signedInMember(service, { cities: [city] });
  const [own, other] = [await createProducer(city, "Coco de Roda"), await createProducer(city, "Outro")];
  const email = testEmail();
  await inviteProducerAccount({ supabase: curator, producerId: own, email: ` ${email.toUpperCase()} ` });
  return { city, curator, own, other, email, account: await signInAs(email) };
}

describe("Producer accounts", () => {
  it("whoever the Curator invites signs in and edits only their own page", async () => {
    const { city, curator, own, other, email, account } = await setUp();
    expect(await listProducerAccounts({ supabase: curator, producerId: own })).toEqual([email]);
    expect(await listOwnProducers({ supabase: account })).toEqual([
      { id: own, name: "Coco de Roda", company: null, socials: null, verified: false, city: city.slug },
    ]);

    const input = { name: "Coco Novo", company: "Zambê", socials: ["@coco"] };
    await updateProducer({ supabase: account, id: own, input });
    expect(await getProducer({ supabase: service, id: own })).toMatchObject(input);
    await expect(updateProducer({ supabase: account, id: own, input: { ...input, name: "outro" } })).rejects.toThrow(
      InvalidProducer,
    );

    await expect(updateProducer({ supabase: account, id: other, input })).rejects.toThrow(ProducerNotFound);
    expect(await getProducer({ supabase: account, id: other })).toBeNull();
    expect((await listProducers({ supabase: account })).map(({ id }) => id)).toEqual([own]);
  });

  it("has nothing of the Curation, and invites nobody", async () => {
    const { city, own, other, email, account } = await setUp();
    expect(await getMember({ supabase: account })).toBeNull();
    await service.from("source_profile").insert({ city_id: city.id, username: "agenda", state: "authorized" });
    for (const table of ["source_profile", "collected_post", "draft", "event", "venue", "member"]) {
      expect((await account.from(table).select("*")).data, table).toEqual([]);
    }
    expect((await account.from("producer").insert({ city_id: city.id, name: "Novo" })).error?.code).toBe("42501");
    expect((await account.from("producer").update({ city_id: 1 }).eq("id", own)).error?.code).toBe("42501");
    for (const producerId of [own, other]) {
      await expect(inviteProducerAccount({ supabase: account, producerId, email: testEmail() })).rejects.toThrow(
        PermissionDenied,
      );
    }
    await removeProducerAccount({ supabase: account, producerId: own, email });
    expect(await listProducerAccounts({ supabase: service, producerId: own })).toEqual([email]);
  });

  it("does not see who else takes care of the same page", async () => {
    const { curator, own, email, account } = await setUp();
    await inviteProducerAccount({ supabase: curator, producerId: own, email: testEmail() });
    expect(await listProducerAccounts({ supabase: account, producerId: own })).toEqual([email]);
  });

  it("loses access at once when removed, even with a session open", async () => {
    const { curator, own, email, account } = await setUp();
    await removeProducerAccount({ supabase: curator, producerId: own, email });
    expect(await listOwnProducers({ supabase: account })).toEqual([]);
    const input = { name: "X", company: null, socials: null };
    await expect(updateProducer({ supabase: account, id: own, input })).rejects.toThrow(ProducerNotFound);
  });

  it("the Curator of another City neither sees, invites nor removes accounts", async () => {
    const { own, email } = await setUp();
    const { supabase: outsider } = await signedInMember(service, { cities: [await createCity(service)] });
    expect(await listProducerAccounts({ supabase: outsider, producerId: own })).toEqual([]);
    await expect(inviteProducerAccount({ supabase: outsider, producerId: own, email: testEmail() })).rejects.toThrow(
      PermissionDenied,
    );
    await removeProducerAccount({ supabase: outsider, producerId: own, email });
    expect(await listProducerAccounts({ supabase: service, producerId: own })).toEqual([email]);
  });

  it("a Curator who is also an account gets only the pages they were invited to", async () => {
    const { city, own } = await setUp();
    const curator = await signedInMember(service, { cities: [city] });
    expect(await listOwnProducers({ supabase: curator.supabase })).toEqual([]);
    await inviteProducerAccount({ supabase: curator.supabase, producerId: own, email: curator.email });
    await inviteProducerAccount({ supabase: curator.supabase, producerId: own, email: curator.email });
    expect((await listOwnProducers({ supabase: curator.supabase })).map(({ id }) => id)).toEqual([own]);
  });

  it("only who was invited may sign up", async () => {
    const { curator, own, email } = await setUp();
    // What Supabase Auth asks before creating a user.
    const answer = async () => (await service.rpc("only_invited", { event: { user: { email: email.toUpperCase() } } })).data;
    expect(await answer()).toEqual({});
    await removeProducerAccount({ supabase: curator, producerId: own, email });
    expect(await answer()).toMatchObject({ error: { http_code: 403 } });
  });

  it("refuses what is not an email", async () => {
    const { curator, own } = await setUp();
    await expect(inviteProducerAccount({ supabase: curator, producerId: own, email: "coco" })).rejects.toThrow(
      InvalidAccount,
    );
  });
});
