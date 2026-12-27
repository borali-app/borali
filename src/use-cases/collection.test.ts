import { describe, expect, it, vi } from "vitest";
import { ExtractionFailed } from "./extract-drafts";
import { createCity } from "@/testing/test-agenda";
import { fakeImageStore, testFlyer } from "@/testing/fake-image-store";
import { fakeExtractor, extractedDraft } from "@/testing/fake-extractor";
import { fakeInstagram, instagramPost } from "@/testing/fake-instagram";
import { signedInMember } from "@/testing/test-member";
import { fakeClock } from "@/testing/fake-clock";
import { testSupabase } from "@/testing/test-supabase";
import { collectPosts, extractPending } from "./collection";
import { PermissionDenied } from "./create-event";
import {
  registerSourceProfile,
  listSourceProfiles,
  changeProfileState,
  InvalidProfile,
  failingProfiles,
} from "./source-profiles";
import { InvalidPost, registerPostByLink } from "./register-post";
import { listPosts, listReviewQueue } from "./review";

const admin = testSupabase();
const clock = fakeClock("2026-12-14T09:00:00Z");

async function setUpCurator() {
  const city = await createCity(admin);
  const curator = await signedInMember(admin, { cities: [city] });
  return { city, supabase: curator.supabase };
}

const username = () => `perfil_${crypto.randomUUID().slice(0, 8)}`;

async function collect(city: string, instagram: ReturnType<typeof fakeInstagram>, imageStore = fakeImageStore()) {
  return collectPosts({ supabase: admin, imageStore, instagram, clock, city });
}

describe("Perfis-fonte", () => {
  it("the Curator registers Source Profiles of their City, pauses them and marks them as declined, without losing history", async () => {
    const { city, supabase } = await setUpCurator();
    const agenda = username();
    const { id } = await registerSourceProfile({ supabase, city: city.slug, username: `@${agenda.toUpperCase()}`, state: "authorized" });
    await registerSourceProfile({ supabase, city: city.slug, username: "zz_recusou", state: "declined" });

    await changeProfileState({ supabase, id, state: "paused" });

    expect(await listSourceProfiles({ supabase, city: city.slug })).toEqual([
      expect.objectContaining({ id, username: agenda, state: "paused", collectedAt: null, failure: null }),
      expect.objectContaining({ username: "zz_recusou", state: "declined" }),
    ]);
    await expect(
      registerSourceProfile({ supabase, city: city.slug, username: agenda, state: "authorized" }),
    ).rejects.toThrow(InvalidProfile);
  });

  it("the Curator cannot write collection data nor who registered the profile", async () => {
    const { city, supabase } = await setUpCurator();
    const row = { city_id: city.id, username: username(), state: "authorized" };

    for (const forged of [{ failure: "inventada" }, { collected_at: "2026-12-01T00:00:00Z" }, { registered_by: "outra@exemplo.com" }]) {
      expect((await supabase.from("source_profile").insert({ ...row, ...forged })).error).not.toBeNull();
    }
    const { data: profile } = await supabase.from("source_profile").insert(row).select("id").single();
    expect((await supabase.from("source_profile").update({ failure: "inventada" }).eq("id", profile!.id)).error).not.toBeNull();
  });

  it("a Curator of another City neither sees nor registers Source Profiles", async () => {
    const { city, supabase } = await setUpCurator();
    const other = await setUpCurator();
    const { id } = await registerSourceProfile({ supabase, city: city.slug, username: username(), state: "authorized" });

    await expect(
      registerSourceProfile({ supabase: other.supabase, city: city.slug, username: username(), state: "authorized" }),
    ).rejects.toThrow(PermissionDenied);
    await expect(changeProfileState({ supabase: other.supabase, id, state: "paused" })).rejects.toThrow(InvalidProfile);
    expect(await listSourceProfiles({ supabase: other.supabase, city: city.slug })).toEqual([]);
  });
});

describe("daily collection", () => {
  it("registers the new Posts of the City's authorized Source Profiles, with caption and image", async () => {
    const { city, supabase } = await setUpCurator();
    const agenda = username();
    await registerSourceProfile({ supabase, city: city.slug, username: agenda, state: "authorized" });
    const post = instagramPost();
    const imageStore = fakeImageStore();

    const result = await collect(
      city.slug,
      fakeInstagram({
        [agenda]: [
          post,
          instagramPost({ imageUrls: [] }),
          instagramPost({ publishedAt: "2026-11-30T12:00:00Z" }),
        ],
      }),
      imageStore,
    );

    expect(result).toEqual({ added: 1, failures: 0 });
    expect(await listPosts({ supabase, city: city.slug })).toEqual([
      expect.objectContaining({ profile: agenda, link: `https://www.instagram.com/p/${post.code}/`, status: "pending" }),
    ]);
    expect(imageStore.storedCount()).toBe(1);
    const [profile] = await listSourceProfiles({ supabase, city: city.slug });
    expect(profile.collectedAt).toBe("2026-12-14T09:00:00+00:00");
  });

  it("never collects profiles that declined or are paused", async () => {
    const { city, supabase } = await setUpCurator();
    const declined = username();
    const paused = username();
    await registerSourceProfile({ supabase, city: city.slug, username: declined, state: "declined" });
    const { id } = await registerSourceProfile({ supabase, city: city.slug, username: paused, state: "authorized" });
    await changeProfileState({ supabase, id, state: "paused" });
    const instagram = fakeInstagram({ [declined]: [instagramPost()], [paused]: [instagramPost()] });

    expect(await collect(city.slug, instagram)).toEqual({ added: 0, failures: 0 });
    expect(instagram.queries).toEqual([]);
  });

  it("is idempotent and ignores posts already registered, including those pasted by link", async () => {
    const { city, supabase } = await setUpCurator();
    const agenda = username();
    await registerSourceProfile({ supabase, city: city.slug, username: agenda, state: "authorized" });
    const pasted = instagramPost();
    await registerPostByLink({
      supabase,
      imageStore: fakeImageStore(),
      input: { city: city.slug, link: `https://www.instagram.com/reel/${pasted.code}/`, profile: agenda, caption: "", images: [testFlyer] },
    });
    const instagram = fakeInstagram({ [agenda]: [pasted, instagramPost()] });

    expect(await collect(city.slug, instagram)).toEqual({ added: 1, failures: 0 });
    expect(await collect(city.slug, instagram)).toEqual({ added: 0, failures: 0 });
    expect(await listPosts({ supabase, city: city.slug })).toHaveLength(2);
  });

  it("records a profile's failure on the dashboard while still collecting the others, and clears it once it works again", async () => {
    const { city, supabase } = await setUpCurator();
    const broken = username();
    const agenda = username();
    await registerSourceProfile({ supabase, city: city.slug, username: broken, state: "authorized" });
    await registerSourceProfile({ supabase, city: city.slug, username: agenda, state: "authorized" });

    expect(await collect(city.slug, fakeInstagram({ [agenda]: [instagramPost()] }))).toEqual({ added: 1, failures: 1 });
    expect(await failingProfiles({ supabase })).toEqual([
      { city: city.slug, username: broken, failure: `@${broken} não é um perfil Business ou Creator.` },
    ]);

    await collect(city.slug, fakeInstagram({ [agenda]: [], [broken]: [] }));
    expect(await failingProfiles({ supabase })).toEqual([]);
  });

  it("extracts the City's pending Posts until the deadline, without stopping when one fails", async () => {
    const { city, supabase } = await setUpCurator();
    const agenda = username();
    await registerSourceProfile({ supabase, city: city.slug, username: agenda, state: "authorized" });
    const imageStore = fakeImageStore();
    await collect(city.slug, fakeInstagram({ [agenda]: [instagramPost(), instagramPost()] }), imageStore);
    const outputs = [{ drafts: "broken" }, { drafts: [extractedDraft()] }];
    const extractor = { async extract() { return outputs.shift(); } };
    const after = new Date("2026-12-14T09:04:00Z");

    expect(
      await extractPending({ supabase: admin, imageStore, extractor, clock, city: city.slug, deadline: clock.now() }),
    ).toEqual({ extracted: 0, failures: 0 });
    expect(
      await extractPending({ supabase: admin, imageStore, extractor, clock, city: city.slug, deadline: after }),
    ).toEqual({ extracted: 1, failures: 1 });
    expect(await listReviewQueue({ supabase, city: city.slug })).toHaveLength(1);
    expect((await listPosts({ supabase, city: city.slug })).map((post) => post.status).sort()).toEqual([
      "pending",
      "processed",
    ]);
  });

  it("stops extracting when the next Posts would fail just the same", async () => {
    const { city, supabase } = await setUpCurator();
    const agenda = username();
    await registerSourceProfile({ supabase, city: city.slug, username: agenda, state: "authorized" });
    const imageStore = fakeImageStore();
    await collect(city.slug, fakeInstagram({ [agenda]: [instagramPost(), instagramPost()] }), imageStore);
    const extract = vi.fn(() => Promise.reject(new ExtractionFailed("no-credit", "Gemini responded 402")));
    const deadline = new Date("2026-12-14T09:04:00Z");

    expect(
      await extractPending({ supabase: admin, imageStore, extractor: { extract }, clock, city: city.slug, deadline }),
    ).toEqual({ extracted: 0, failures: 1 });
    expect(extract).toHaveBeenCalledOnce();
    expect((await listPosts({ supabase, city: city.slug })).map((post) => post.extractionFailure).sort()).toEqual([
      "no-credit",
      null,
    ]);
  });
});

describe("pasting a link from a Business profile", () => {
  it("fetches every image and the caption from Instagram when the Curator attaches none", async () => {
    const { city, supabase } = await setUpCurator();
    const agenda = username();
    const post = instagramPost({
      caption: "Sarau quinta!",
      imageUrls: ["https://cdn.instagram.exemplo/capa.jpg", "https://cdn.instagram.exemplo/sarau.jpg"],
    });
    const imageStore = fakeImageStore();
    const instagram = fakeInstagram({ [agenda]: [instagramPost(), post] }, { [post.imageUrls[1]]: testFlyer });

    const registered = await registerPostByLink({
      supabase,
      imageStore,
      instagram,
      input: { city: city.slug, link: `https://www.instagram.com/p/${post.code}/`, profile: `@${agenda}` },
    });

    expect(registered).toHaveProperty("id");
    const extractor = fakeExtractor({ drafts: [] });
    await extractPending({ supabase, imageStore, extractor, clock, city: city.slug, deadline: new Date("2026-12-15") });
    expect(extractor.inputs[0]).toMatchObject({
      images: [{ type: "image/jpeg" }, testFlyer],
      caption: "Sarau quinta!",
    });
  });

  it("asks for the images when the post is not among the profile's recent ones or the profile is not Business", async () => {
    const { city, supabase } = await setUpCurator();
    const agenda = username();
    const input = { city: city.slug, link: "https://www.instagram.com/p/Cnaoachado/", profile: agenda };

    await expect(
      registerPostByLink({ supabase, imageStore: fakeImageStore(), instagram: fakeInstagram({ [agenda]: [instagramPost()] }), input }),
    ).rejects.toThrow(InvalidPost);
    await expect(
      registerPostByLink({ supabase, imageStore: fakeImageStore(), instagram: fakeInstagram({}), input }),
    ).rejects.toThrow(/Anexe as imagens/);
    await expect(registerPostByLink({ supabase, imageStore: fakeImageStore(), input })).rejects.toThrow(/Anexe as imagens/);
  });
});
