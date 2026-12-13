import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

const diaEmFortaleza = (dias: number) =>
  new Date(Date.now() + dias * 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });

test("Curador entra por link de acesso, cria um Evento e o vê na agenda de Natal", async ({ page }) => {
  const email = `curador-${Date.now()}@exemplo.com`;
  const { data: natal } = await supabase.from("cidade").select("id").eq("slug", "natal").single();
  await supabase.from("membro").insert({ email, papel: "curador" });
  await supabase.from("membro_cidade").insert({ email, cidade_id: natal!.id });
  const { error: erroUsuario } = await supabase.auth.admin.createUser({ email, email_confirm: true });
  expect(erroUsuario).toBeNull();
  const { data: link, error } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  expect(error).toBeNull();

  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await expect(page.getByText(`Você entrou como ${email} (Curador).`)).toBeVisible();
  await page.getByRole("link", { name: "criar Evento" }).click();

  const titulo = `Sarau no Beco ${Date.now()}`;
  await page.getByLabel("Título").fill(titulo);
  await page.getByLabel("Descrição", { exact: true }).fill("Poesia potiguar com microfone aberto.");
  await page.getByLabel("Formato").selectOption("Sarau");
  await page.getByLabel("Literatura").check();
  await page.getByLabel("Buscar Local").fill("Beco da Lama");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByLabel(/Usar “Beco da Lama” como texto livre/).check();
  await page.getByLabel("Início da Sessão 1").fill(`${diaEmFortaleza(1)}T19:00`);
  await page.getByRole("button", { name: "Adicionar Sessão" }).click();
  await page.getByLabel("Início da Sessão 2").fill(`${diaEmFortaleza(2)}T19:00`);
  await page.getByRole("button", { name: "Publicar Evento" }).click();

  await expect(page.getByRole("heading", { name: titulo })).toBeVisible();

  await page.goto("/natal");
  const sessoes = page.getByRole("listitem").filter({ hasText: titulo });
  await expect(sessoes).toHaveCount(2);
  await expect(sessoes.first()).toContainText("19:00");
  await expect(sessoes.first()).toContainText("Beco da Lama");
});

test("e-mail não convidado não recebe link de acesso", async ({ page }) => {
  await page.goto("/entrar");

  await page.getByLabel("E-mail").fill(`intrusa-${Date.now()}@exemplo.com`);
  await page.getByRole("button", { name: "Receber link de acesso" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Este e-mail não foi convidado." })).toBeVisible();
});

test("a curadoria pede login", async ({ page }) => {
  await page.goto("/curadoria/eventos/novo");

  await expect(page).toHaveURL("/entrar");
});
