import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

async function signIn(page: Page, email: string) {
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
}

const day = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });

/** Everything but the accessibility features. */
async function fillIn(page: Page, title: string) {
  await page.getByLabel("Título").fill(title);
  await page.getByRole("textbox", { name: "Descrição" }).fill("Roda aberta.");
  const flyer = await sharp({ create: { width: 200, height: 300, channels: 3, background: "#e8590c" } }).png().toBuffer();
  await page.getByLabel(/^Flyer/).setInputFiles({ name: "flyer.png", mimeType: "image/png", buffer: flyer });
  await page.getByRole("combobox", { name: "Formato" }).selectOption("Show");
  await page.getByRole("checkbox", { name: "Música" }).check();
  await page.getByLabel("Nome do Local").fill("Beco da Lama");
  await page.getByLabel(/^Endereço/).fill("Rua Dr. José Ivo, Natal");
  await page.getByLabel("Início da Sessão 1").fill(`${day(8)}T19:00`);
  await page.getByRole("combobox", { name: "Gratuito" }).selectOption("Sim");
  await page.getByRole("combobox", { name: "Classificação indicativa" }).selectOption("Livre");
  await page.getByRole("combobox", { name: "Espaço kids" }).selectOption("Não");
  await page.getByRole("checkbox", { name: "Li e aceito" }).check();
}

test("a Producer sends an Event, the Curator approves it and it goes live with the Producer's credit", async ({
  page,
  browser,
}) => {
  test.slow();
  const suffix = Date.now().toString(36);
  const [curator, guest] = [`curadoria-envio-${suffix}@exemplo.com`, `envio-${suffix}@exemplo.com`];
  const name = `Coco ${suffix}`;
  const title = `Coco na Calçada ${suffix}`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email: curator, role: "curator" });
  await supabase.from("member_city").insert({ email: curator, city_id: natal!.id });
  const { data: producer } = await supabase
    .from("producer")
    .insert({ city_id: natal!.id, name, socials: ["@coco"] })
    .select("id")
    .single();
  await supabase.from("producer_account").insert({ producer_id: producer!.id, email: guest });

  await signIn(page, guest);
  await page.getByRole("link", { name: "enviar Evento" }).click();
  await page.getByLabel("Início da Sessão 1").fill(`${day(2)}T19:00`);
  await expect(page.getByText("Faltam menos de 5 dias")).toBeVisible();
  await page.getByLabel("Início da Sessão 1").fill(`${day(8)}T19:00`);
  await expect(page.getByText("Faltam menos de 5 dias")).toBeHidden();
  await fillIn(page, title);
  await page.getByRole("button", { name: "Enviar para Revisão" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Marque os recursos de acessibilidade", {
    timeout: 15_000,
  });
  await expect(page.getByLabel("Título")).toHaveValue(title);
  await page.getByRole("checkbox", { name: "Nenhum destes recursos" }).check();
  await page.getByRole("button", { name: "Enviar para Revisão" }).click();
  await expect(page.getByRole("status")).toContainText("Evento enviado", { timeout: 20_000 });
  const sent = page.getByRole("listitem").filter({ hasText: title });
  await expect(sent).toContainText("em Revisão");

  const curatorContext = await browser.newContext();
  const review = await curatorContext.newPage();
  await signIn(review, curator);
  await review.goto("/curadoria/revisao?cidade=natal");
  await expect(review.getByRole("listitem").filter({ hasText: title })).toContainText(`Envio de ${name}`);
  await review.getByRole("link", { name: title }).click();
  await expect(review.getByRole("img", { name: "Flyer enviado" })).toBeVisible();
  await expect(review.getByLabel("Produtor 1")).toHaveValue(String(producer!.id));
  await review.getByRole("button", { name: "Aprovar como novo Evento" }).click();
  await expect(review.getByRole("heading", { name: title })).toBeVisible({ timeout: 20_000 });
  await expect(review.getByText(`Enviado por: ${name}`)).toBeVisible();

  await page.goto("/produtor");
  await sent.getByRole("link", { name: "no ar" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  // Once verified, the next one skips the Review.
  review.on("dialog", (dialog) => dialog.accept());
  await review.goto(`/curadoria/produtores/${producer!.id}`);
  await review.getByRole("button", { name: "Marcar como verificado" }).click();
  await expect(review.getByRole("button", { name: "Tirar a verificação" })).toBeVisible({ timeout: 15_000 });
  await curatorContext.close();

  await page.goto(`/produtor/${producer!.id}/enviar`);
  await fillIn(page, `${title}, edição 2`);
  await page.getByRole("checkbox", { name: "Nenhum destes recursos" }).check();
  await page.getByRole("button", { name: "Publicar Evento" }).click();
  await expect(page.getByRole("status")).toContainText("Evento publicado", { timeout: 20_000 });
  await page.getByRole("listitem").filter({ hasText: "edição 2" }).getByRole("link", { name: "no ar" }).click();
  await expect(page.getByRole("heading", { name: `${title}, edição 2` })).toBeVisible();
});

test("the terms of use open from the footer", async ({ page }) => {
  await page.goto("/privacidade");
  await page.getByRole("contentinfo").getByRole("link", { name: "Termos de uso" }).click();
  await expect(page.getByRole("heading", { name: "Termos de uso para Produtores culturais" })).toBeVisible();
});
