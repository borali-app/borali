import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

const slug = `city-${randomUUID()}`;
const name = `Mossoró ${slug.slice(5, 13)}`;

test.beforeAll(async () => {
  const { error } = await supabase.from("city").insert({
    slug,
    name,
    time_zone: "America/Fortaleza",
    latitude: -5.19,
    longitude: -37.34,
    is_listed: true,
  });
  if (error) throw error;
});
test.afterAll(async () => {
  await supabase.from("city").delete().eq("slug", slug);
});

test.describe("near a City", () => {
  test.use({ extraHTTPHeaders: { "x-vercel-ip-latitude": "-5.2", "x-vercel-ip-longitude": "-37.3" } });

  test("the public chooses the City once, and can change it", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Parece que você está perto de")).toContainText(name);
    await page.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { name: `Agenda cultural de ${name}` })).toBeVisible();

    await page.goto("/");
    await expect(page).toHaveURL(`/${slug}`);

    await page.getByRole("link", { name: "Trocar de Cidade" }).click();
    await page.getByRole("link", { name: "Natal", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Agenda cultural de Natal" })).toBeVisible();
    await page.goto("/");
    await expect(page).toHaveURL("/natal");
  });
});

test("who opens an agenda directly is not asked for the City later", async ({ page }) => {
  await page.goto(`/${slug}`);
  await expect(page.getByRole("heading", { name: `Agenda cultural de ${name}` })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("borali:city"))).toBe(slug);
  await page.goto("/");
  await expect(page).toHaveURL(`/${slug}`);
});
