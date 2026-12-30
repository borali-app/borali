import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

const dayInFortaleza = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });

test("a Curator fills in every field, and the public sees them and acts on them", async ({ page, context }) => {
  const suffix = Date.now().toString(36);
  const email = `completa-${suffix}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const venueName = `Teatro ${suffix}`;
  await supabase.from("venue").insert({
    city_id: natal!.id,
    name: venueName,
    municipality: "Natal",
    address: "Praça Augusto Severo, 251",
    latitude: -5.78,
    longitude: -35.2,
  });

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await page.getByRole("link", { name: "Locais" }).click();
  await page.getByRole("link", { name: venueName }).click();
  await page.getByRole("checkbox", { name: "Elevador" }).check();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: venueName })).toContainText("Elevador");

  await page.goto("/curadoria/eventos/novo?cidade=natal");
  const title = `Festival ${suffix}`;
  await page.getByLabel("Título").fill(title);
  await page.getByLabel("Formato").selectOption("Festival");
  await page.getByRole("checkbox", { name: "Música" }).check();
  await page.getByLabel("Buscar Local").fill(venueName);
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByLabel(new RegExp(`${venueName}.*já cadastrado`)).check();
  await page.getByLabel("Início da Sessão 1").fill(`${dayInFortaleza(1)}T19:00`);
  await page.getByRole("combobox", { name: "Gratuito" }).selectOption("Não");
  await page.getByLabel("Valor em reais (ou o mínimo)").fill("50");
  await page.getByLabel("Valor máximo (opcional)").fill("20");
  await page.getByLabel("Couvert artístico em reais").fill("12.5");
  await page.getByLabel("Link de ingresso").fill("https://ingressos.exemplo/1");
  await page.getByLabel(/^Programação/).fill("19:00 Abertura\n20h30 Dona Joana");
  await page.getByLabel(/^Imagem do layout/).setInputFiles({
    name: "layout.png",
    mimeType: "image/png",
    buffer: await sharp({ create: { width: 300, height: 200, channels: 3, background: "red" } }).png().toBuffer(),
  });
  await page.getByLabel("Classificação indicativa").selectOption("Livre");
  await page.getByLabel("Espaço kids").selectOption("Sim");
  await page.getByRole("checkbox", { name: "Na rua" }).check();
  await page.getByRole("checkbox", { name: "Libras" }).check();
  await page.getByLabel(/^Contato/).fill("(84) 99999-0000");
  await page.getByLabel(/^Redes/).fill("@festival_natal");
  await page.getByRole("button", { name: "Publicar Evento" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "O valor máximo do ingresso" })).toBeVisible();
  await page.getByLabel("Valor máximo (opcional)").fill("80");
  await page.getByRole("button", { name: "Publicar Evento" }).click();

  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const article = page.getByRole("article");
  for (const text of [
    /Ingresso: R\$\s50,00 a R\$\s80,00/,
    /Couvert artístico: R\$\s12,50/,
    "Classificação: livre",
    "Espaço kids: sim",
    "Estacionamento: na rua",
  ]) {
    await expect(article.getByText(text)).toBeVisible();
  }
  await expect(article.getByRole("listitem").filter({ hasText: /^(Libras|Elevador)$/ })).toHaveCount(2);
  await expect(article.getByRole("listitem").filter({ hasText: /Abertura|Dona Joana/ })).toHaveText([
    "19:00 Abertura",
    "20:30 Dona Joana",
  ]);
  await expect(article.getByRole("listitem").locator("time", { hasText: /^(19:00|20:30)$/ })).toHaveCount(2);
  const layout = article.getByRole("img", { name: /^Layout do local/ });
  await layout.scrollIntoViewIfNeeded();
  await expect.poll(() => layout.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(300);
  await expect(article.getByRole("link", { name: "Ingressos" })).toHaveAttribute("href", "https://ingressos.exemplo/1");
  await expect(article.getByRole("link", { name: "(84) 99999-0000" })).toHaveAttribute("href", "tel:84999990000");
  await expect(article.getByRole("link", { name: "@festival_natal" })).toHaveAttribute(
    "href",
    "https://www.instagram.com/festival_natal/",
  );

  await expect(article.getByRole("link", { name: "Google Maps" })).toHaveAttribute("href", /destination=-5.78%2C-35.2/);
  await expect(article.getByRole("link", { name: "Uber" })).toHaveAttribute("href", /^https:\/\/m\.uber\.com\/ul\//);
  await expect(article.getByText("término não informado")).toBeVisible();
  const url = page.url();
  await expect(article.getByRole("link", { name: "Adicionar ao Google Agenda" })).toHaveAttribute(
    "href",
    new RegExp(encodeURIComponent(url)),
  );
  const ics = await page.request.get(`${url}/agenda.ics`);
  expect(ics.headers()["content-type"]).toContain("text/calendar");
  expect(await ics.text()).toContain(`SUMMARY:${title}`);

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  await article.getByRole("button", { name: "Compartilhar" }).click();
  await expect(article.getByText("Link copiado.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  await page.evaluate(() =>
    Object.defineProperty(navigator, "share", {
      value: async (data: ShareData) => void (document.body.dataset.shared = data.url),
      configurable: true,
    }),
  );
  await article.getByRole("button", { name: "Compartilhar" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", url);
});

test("a Past Event keeps its page, marked as over and without empty fields", async ({ page }) => {
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  const title = `Sarau que passou ${Date.now()}`;
  const { id } = await createEvent(supabase, {
    city: natal!,
    title,
    sessions: [{ start: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(), venue: "Beco da Lama" }],
  });

  await page.goto(`/natal/eventos/${id}`);

  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText("Evento encerrado")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Sessões"]);
  await expect(page.getByRole("link", { name: "Adicionar ao Google Agenda" })).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  expect((await page.request.get(`/natal/eventos/${id}/agenda.ics`)).status()).toBe(404);
  expect((await page.request.get("/api/cron/clean-images")).status()).toBe(401);
  expect((await page.request.get("/api/cron/generate-sessions")).status()).toBe(401);
  expect((await page.request.get("/api/cron/send-reminders")).status()).toBe(401);
  expect((await page.request.get("/api/cron/send-weekly-digest")).status()).toBe(401);
  expect((await page.request.get("/api/cron/send-change-notices")).status()).toBe(401);

  const email = `arquivo-${id}@exemplo.com`;
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await page.getByRole("link", { name: "Arquivo" }).click();
  await page.getByRole("listitem").filter({ hasText: title }).getByRole("link", { name: "ver página" }).click();
  await expect(page.getByText("Evento encerrado")).toBeVisible();
});

test("an Event of today without a time is not over", async ({ page }) => {
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  const title = `Sem horário ${Date.now().toString(36)}`;
  const { id } = await createEvent(supabase, {
    city: natal!,
    title,
    sessions: [{ start: `${dayInFortaleza(0)}T03:00:00Z`, venue: "Beco da Lama" }],
  });

  await page.goto(`/natal/eventos/${id}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText("horário não informado").first()).toBeVisible();
  await expect(page.getByText("Evento encerrado")).toHaveCount(0);
  await expect(page.getByText("00:00")).toHaveCount(0);

  await page.goto("/natal?quando=hoje");
  await expect(page.getByRole("article").filter({ hasText: title })).toContainText("horário não informado");
});
