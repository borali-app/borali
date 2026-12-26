import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

test("a Curator creates a weekly Event, pauses, resumes and ends it", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const email = `recorrencia-${suffix}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);

  await page.getByRole("link", { name: "criar Evento" }).click();
  const title = `Forró fixo ${suffix}`;
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });
  await page.getByLabel("Título").fill(title);
  // The long options of the selects must fit the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.getByLabel("Formato").selectOption("Show");
  await page.getByLabel("Música").check();
  await page.getByLabel("Buscar Local").fill("Beco da Lama");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByLabel(/como texto livre/).check();
  await page.getByLabel("Início da Sessão 1").fill(`${tomorrow}T19:00`);
  await page.getByLabel("Repetir a primeira Sessão").selectOption("Toda semana");
  await page.getByRole("button", { name: "Publicar Evento" }).click();

  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText(/^(Toda|Todo) .+, às 19:00\.$/)).toBeVisible();
  const id = /\/eventos\/(\d+)/.exec(page.url())![1];
  await page.goto("/natal");
  await expect(page.getByRole("listitem").filter({ hasText: title })).toHaveCount(9);

  await page.goto(`/curadoria/eventos/${id}`);
  const section = page.getByRole("region", { name: "Recorrência" });
  await section.getByRole("button", { name: "Pausar" }).click();
  await expect(section.getByText("Pausada: sem próximas datas.")).toBeVisible();
  await page.goto(`/natal/eventos/${id}`);
  await expect(page.getByText("Programação pausada")).toBeVisible();

  await page.goto(`/curadoria/eventos/${id}`);
  await section.getByRole("button", { name: "Retomar" }).click();
  await expect(section.getByRole("button", { name: "Pausar" })).toBeVisible();
  await section.getByRole("button", { name: "Encerrar hoje" }).click();
  await expect(section.getByText("A Recorrência ainda não começou.")).toBeVisible();

  await section.getByText("Mudar a Recorrência").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await section.getByLabel("Repetir até (opcional)").fill(tomorrow);
  await section.getByRole("button", { name: "Salvar Recorrência" }).click();
  await expect(section.getByText(/às 19:00, até/)).toBeVisible();
  await page.goto("/natal");
  await expect(page.getByRole("listitem").filter({ hasText: title })).toHaveCount(1);
});
