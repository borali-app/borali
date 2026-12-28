import { describe, expect, it } from "vitest";
import { createCity } from "@/testing/test-agenda";
import { testEmail, signInAs, signedInMember, anonymousSupabase } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { PermissionDenied } from "./create-event";
import { inviteMember, getMember, listMembers, OwnAccess, removeMember } from "./members";

const admin = testSupabase();

describe("members", () => {
  it("the Admin invites a Curator to Cities, and the Curator signs in seeing only those", async () => {
    const natal = await createCity(admin);
    await createCity(admin);
    const adminMember = await signedInMember(admin, { role: "admin" });
    const email = testEmail();

    await inviteMember({
      supabase: adminMember.supabase,
      invite: { email: email.toUpperCase(), role: "curator", cities: [natal.slug] },
    });

    const curator = await signInAs(email);
    expect(await getMember({ supabase: curator })).toEqual({
      email,
      role: "curator",
      cities: [{ slug: natal.slug, name: "Cidade de teste", timeZone: "America/Fortaleza" }],
    });
  });

  it("the Admin sees who was invited and to which Cities", async () => {
    const city = await createCity(admin);
    const adminMember = await signedInMember(admin, { role: "admin" });
    const email = testEmail();
    await inviteMember({ supabase: adminMember.supabase, invite: { email, role: "curator", cities: [city.slug] } });

    const members = await listMembers({ supabase: adminMember.supabase });

    expect(members).toContainEqual({ email, role: "curator", cities: [{ slug: city.slug, name: "Cidade de teste" }] });
    expect(members).toContainEqual({ email: adminMember.email, role: "admin", cities: [] });
  });

  it("the Curator does not see the other invites", async () => {
    const city = await createCity(admin);
    await signedInMember(admin, { cities: [city] });
    const curator = await signedInMember(admin, { cities: [city] });

    const members = await listMembers({ supabase: curator.supabase });

    expect(members.map((member) => member.email)).toEqual([curator.email]);
  });

  it("the Admin sees every City", async () => {
    const city = await createCity(admin);
    const adminMember = await signedInMember(admin, { role: "admin" });

    const member = await getMember({ supabase: adminMember.supabase });

    expect(member?.role).toBe("admin");
    expect(member?.cities.map((c) => c.slug)).toContain(city.slug);
  });

  it("the Curator cannot invite anyone", async () => {
    const city = await createCity(admin);
    const curator = await signedInMember(admin, { cities: [city] });

    await expect(
      inviteMember({
        supabase: curator.supabase,
        invite: { email: testEmail(), role: "curator", cities: [city.slug] },
      }),
    ).rejects.toThrow(PermissionDenied);
  });

  it("the Admin removes a Curator's access, even with a session open", async () => {
    const city = await createCity(admin);
    const adminMember = await signedInMember(admin, { role: "admin" });
    const curator = await signedInMember(admin, { cities: [city] });
    const addProfile = async () =>
      (await curator.supabase.from("source_profile").insert({ city_id: cityId, username: "x", state: "authorized" })).error;
    const cityId = (await admin.from("city").select("id").eq("slug", city.slug).single()).data!.id;

    await removeMember({ supabase: adminMember.supabase, email: curator.email });

    expect(await getMember({ supabase: curator.supabase })).toBeNull();
    expect((await addProfile())?.code).toBe("42501");
  });

  it("nobody removes or demotes themselves, and the Curator removes no one", async () => {
    const city = await createCity(admin);
    const adminMember = await signedInMember(admin, { role: "admin" });
    const curator = await signedInMember(admin, { cities: [city] });

    await expect(removeMember({ supabase: adminMember.supabase, email: adminMember.email })).rejects.toThrow(OwnAccess);
    const demotion = { email: adminMember.email, role: "curator" as const, cities: [city.slug] };
    await expect(inviteMember({ supabase: adminMember.supabase, invite: demotion })).rejects.toThrow(PermissionDenied);
    for (const { email } of [adminMember, curator]) {
      await expect(removeMember({ supabase: curator.supabase, email })).rejects.toThrow(PermissionDenied);
    }
    expect((await getMember({ supabase: adminMember.supabase }))?.role).toBe("admin");
  });

  it("the Admin changes the Cities of someone already invited", async () => {
    const natal = await createCity(admin);
    const mossoro = await createCity(admin);
    const adminMember = await signedInMember(admin, { role: "admin" });
    const curator = await signedInMember(admin, { cities: [natal] });

    await inviteMember({
      supabase: adminMember.supabase,
      invite: { email: curator.email, role: "curator", cities: [mossoro.slug] },
    });

    const member = await getMember({ supabase: curator.supabase });
    expect(member?.cities.map((c) => c.slug)).toEqual([mossoro.slug]);
  });

  it("an email that was not invited cannot sign in", async () => {
    await expect(signInAs(testEmail())).rejects.toThrow("Este e-mail não foi convidado.");
  });

  it("someone not signed in cannot query permissions through the API", async () => {
    const anonymous = anonymousSupabase();
    expect((await anonymous.rpc("is_admin")).error).not.toBeNull();
    expect((await anonymous.rpc("can_curate", { city: 1 })).error).not.toBeNull();
    expect((await anonymous.rpc("curated_cities")).error).not.toBeNull();
  });
});
