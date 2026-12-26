import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

const dayInFortaleza = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });

test("a Curator signs in by link, creates an Event and sees it in the Natal agenda", async ({ page }) => {
  const email = `curador-${Date.now()}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  const { error: userError } = await supabase.auth.admin.createUser({ email, email_confirm: true });
  expect(userError).toBeNull();
  const { data: link, error } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  expect(error).toBeNull();

  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await expect(page.getByText(`Você entrou como ${email} (Curador).`)).toBeVisible();
  await page.getByRole("link", { name: "criar Evento" }).click();

  const title = `Sarau no Beco ${Date.now()}`;
  await page.getByLabel("Título").fill(title);
  await page.getByLabel("Descrição", { exact: true }).fill("Poesia potiguar com microfone aberto.");
  await page.getByLabel("Formato").selectOption("Sarau");
  await page.getByLabel("Literatura").check();
  await page.getByLabel("Buscar Local").fill("Beco da Lama");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page.getByText("A busca no Google falhou")).toBeVisible();
  await page.getByLabel(/Usar “Beco da Lama” como texto livre/).check();
  await page.getByLabel("Início da Sessão 1").fill(`${dayInFortaleza(1)}T19:00`);
  await page.getByRole("button", { name: "Adicionar Sessão" }).click();
  await page.getByLabel("Início da Sessão 2").fill(`${dayInFortaleza(2)}T19:00`);
  await page.getByRole("button", { name: "Publicar Evento" }).click();

  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  await page.goto("/natal");
  const sessions = page.getByRole("listitem").filter({ hasText: title });
  await expect(sessions).toHaveCount(2);
  await expect(sessions.first()).toContainText("19:00");
  await expect(sessions.first()).toContainText("Beco da Lama");
});

test("an email that was not invited gets no sign-in link", async ({ page }) => {
  await page.goto("/entrar");

  await page.getByLabel("E-mail").fill(`intrusa-${Date.now()}@exemplo.com`);
  await page.getByRole("button", { name: "Receber link de acesso" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Este e-mail não foi convidado." })).toBeVisible();
});

test("curation requires signing in", async ({ page }) => {
  await page.goto("/curadoria/eventos/novo");

  await expect(page).toHaveURL("/entrar");
});
