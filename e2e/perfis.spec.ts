import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

test("Curador cadastra e pausa Perfil-fonte e vê no painel a falha da coleta", async ({ page }) => {
  const sufixo = Date.now().toString(36);
  const email = `fontes-${sufixo}@exemplo.com`;
  const { data: natal } = await supabase.from("cidade").select("id").eq("slug", "natal").single();
  await supabase.from("membro").insert({ email, papel: "curador" });
  await supabase.from("membro_cidade").insert({ email, cidade_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const quebrado = `quebrado_${sufixo}`;
  await supabase.from("perfil_fonte").insert({
    cidade_id: natal!.id,
    usuario: quebrado,
    estado: "autorizado",
    falha: `@${quebrado} não foi encontrado como perfil Business ou Creator.`,
    falhou_em: new Date().toISOString(),
  });

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await expect(page.getByRole("alert", { name: "Falhas na coleta" })).toContainText(`@${quebrado}`);

  await page.getByRole("link", { name: "Perfis-fonte" }).click();
  await page.getByLabel("Perfil (@)").fill(`recusou_${sufixo}`);
  await page.getByLabel("Resposta do perfil").selectOption("recusou");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByRole("status")).toHaveText(`@recusou_${sufixo} foi cadastrado.`);
  await expect(page.getByLabel("Resposta do perfil")).toHaveValue("autorizado");
  await expect(page.getByLabel("Perfil (@)")).toHaveValue("");

  const agenda = `agenda_${sufixo}`;
  await page.getByLabel("Perfil (@)").fill(`@${agenda}`);
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByRole("status")).toHaveText(`@${agenda} foi cadastrado.`);

  const item = page.getByRole("listitem").filter({ hasText: `@${agenda}` });
  await expect(item).toContainText("coleta ativa");
  await item.getByRole("button", { name: "Pausar" }).click();
  await expect(item).toContainText("pausado");
  await expect(item.getByRole("button", { name: "Retomar" })).toBeVisible();
});
