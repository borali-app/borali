import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

test("the public opens the Natal agenda, which works as a PWA", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL("/natal");
  await expect(page.getByRole("heading", { name: "Agenda cultural de Natal" })).toBeVisible();

  const manifest = await page.request.get("/manifest.webmanifest");
  expect(await manifest.json()).toMatchObject({ name: "Borali", lang: "pt-BR" });

  await page.waitForFunction(async () => {
    const record = await navigator.serviceWorker.ready;
    return record.active?.state === "activated";
  });
});

test("the public sees an Event in the Natal agenda and opens its page", async ({ page }) => {
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  const title = `Forró na Ribeira ${Date.now()}`;
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await createEvent(supabase, {
    city: natal!,
    title,
    description: "Forró pé de serra a noite toda.",
    imageUrl: "https://exemplo.com/forro.jpg",
    format: "Festa",
    categories: ["Música", "Dança"],
    sessions: [{ start: tomorrow.toISOString(), venue: { name: "Largo da Rua Chile", municipality: "Natal" } }],
  });

  await page.goto("/natal");
  const item = page.getByRole("listitem").filter({ hasText: title });
  await expect(item).toContainText("Largo da Rua Chile, Natal");
  await expect(item).toContainText("Festa · Dança, Música · Confirmado");

  await item.getByRole("link", { name: title }).click();

  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText("Forró pé de serra a noite toda.")).toBeVisible();
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://exemplo.com/forro.jpg");
  const input = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(input[0]).toMatchObject({
    "@type": "Event",
    name: title,
    startDate: tomorrow.toISOString(),
    location: { "@type": "Place", name: "Largo da Rua Chile" },
  });
});
