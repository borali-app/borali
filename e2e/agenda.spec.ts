import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { createCity, createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

test("the public opens the Natal agenda, which works as a PWA", async ({ page }) => {
  await page.goto("/natal");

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
  await expect(item).toContainText("Festa · Dança, Música");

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

test("the public filters the agenda, shares the link and opens an Event", async ({ page }) => {
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  const suffix = Date.now();
  const tomorrow = new Date(suffix + 24 * 60 * 60 * 1000).toISOString();
  const free = `Cortejo gratuito ${suffix}`;
  const paid = `Espetáculo pago ${suffix}`;
  for (const [title, isFree] of [[free, true], [paid, false]] as const) {
    await createEvent(supabase, {
      city: natal!,
      title,
      isFree,
      categories: ["Circo"],
      sessions: [{ start: tomorrow, venue: "Parque das Dunas" }],
    });
  }

  await page.goto("/natal");
  await expect(page.getByRole("link", { name: paid })).toBeVisible();

  await page.getByText("Filtrar", { exact: true }).click();
  await page.getByLabel("Preço do ingresso").selectOption("Gratuito");
  await page.getByRole("checkbox", { name: "Circo" }).check();
  await page.getByRole("button", { name: "Aplicar filtros" }).click();

  await expect(page).toHaveURL("/natal?preco=gratuito&categoria=circo");
  await expect(page.getByRole("link", { name: free })).toBeVisible();
  await expect(page.getByRole("link", { name: paid })).toBeHidden();

  await page.reload();
  await page.getByText("Filtrar (2)").click();
  await expect(page.getByLabel("Preço do ingresso")).toHaveValue("gratuito");
  await expect(page.getByRole("checkbox", { name: "Circo" })).toBeChecked();
  await expect(page.getByRole("link", { name: paid })).toBeHidden();

  await page.getByRole("link", { name: free }).click();
  await expect(page.getByRole("heading", { level: 1, name: free })).toBeVisible();

  await page.goBack();
  await page.getByRole("link", { name: "Limpar filtros" }).click();
  await expect(page).toHaveURL("/natal");
  await expect(page.getByRole("link", { name: paid })).toBeVisible();
});

test("the agenda tells what is on today, what comes next and what changed", async ({ page }) => {
  const city = await createCity(supabase);
  const at = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  const agenda = () => page.goto(`/${city.slug}`);
  await agenda();
  await expect(page.getByText("Nada ainda")).toBeVisible();

  const next = await createEvent(supabase, {
    city,
    title: "Baile da Virada",
    isFree: false,
    sessions: [{ start: at(72), venue: "Galpão" }],
  });
  await supabase.from("event").update({ price_min: 40 }).eq("id", next.id);
  await createEvent(supabase, {
    city,
    title: "Circo adiado",
    status: "postponed",
    sessions: [{ start: at(96), venue: "Lona" }],
  });
  await agenda();
  await expect(page.getByText("Vem aí")).toBeVisible();
  const upcoming = page.getByRole("region", { name: "Próximos eventos" }).getByRole("listitem");
  await expect(upcoming).toHaveCount(2);
  await expect(upcoming.first()).toContainText(/R\$\s40,00 · Show · Música/);
  await expect(upcoming.last()).toContainText("Adiado");

  await createEvent(supabase, {
    city,
    title: "Mostra de gravuras",
    isFree: true,
    sessions: [{ start: at(-72), end: at(72), venue: "Pinacoteca" }],
  });
  await agenda();
  await expect(page.getByText("Hoje tem")).toBeVisible();
  const today = page.getByRole("region", { name: "Eventos de hoje" }).getByRole("listitem");
  await expect(today).toContainText("Em cartaz");
  await expect(today).toContainText("Desde");

  const quick = page.getByRole("list", { name: "Filtros rápidos" });
  await expect(quick.getByRole("link", { name: "Tudo" })).toHaveAttribute("aria-current", "true");
  await quick.getByRole("link", { name: "Gratuito" }).click();
  await expect(page).toHaveURL(`/${city.slug}?preco=gratuito`);
  await expect(quick.getByRole("link", { name: "Gratuito" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("link", { name: "Mostra de gravuras" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Baile da Virada" })).toBeHidden();
});
