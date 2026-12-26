import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

test("a Curator registers and pauses a Source Profile and sees the collection failure on the dashboard", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const email = `fontes-${suffix}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const broken = `quebrado_${suffix}`;
  await supabase.from("source_profile").insert({
    city_id: natal!.id,
    username: broken,
    state: "authorized",
    failure: `@${broken} não foi encontrado como perfil Business ou Creator.`,
    failed_at: new Date().toISOString(),
  });

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await expect(page.getByRole("alert", { name: "Falhas na coleta" })).toContainText(`@${broken}`);

  await page.getByRole("link", { name: "Perfis-fonte" }).click();
  await page.getByLabel("Perfil (@)").fill(`recusou_${suffix}`);
  await page.getByLabel("Resposta do perfil").selectOption("declined");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByRole("status")).toHaveText(`@recusou_${suffix} foi cadastrado.`);
  await expect(page.getByLabel("Resposta do perfil")).toHaveValue("authorized");
  await expect(page.getByLabel("Perfil (@)")).toHaveValue("");

  const agenda = `agenda_${suffix}`;
  await page.getByLabel("Perfil (@)").fill(`@${agenda}`);
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByRole("status")).toHaveText(`@${agenda} foi cadastrado.`);

  const item = page.getByRole("listitem").filter({ hasText: `@${agenda}` });
  await expect(item).toContainText("coleta ativa");
  await item.getByRole("button", { name: "Pausar" }).click();
  await expect(item).toContainText("pausado");
  await expect(item.getByRole("button", { name: "Retomar" })).toBeVisible();
});
