import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

async function signIn(page: Page, role: "admin" | "curator") {
  const email = `pessoa-${randomUUID()}@exemplo.com`;
  await supabase.from("member").insert({ email, role });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

test("an Admin creates a City with its Regions, and removes someone's access", async ({ page }) => {
  const slug = `city-${randomUUID()}`;
  const guest = `convidada-${randomUUID()}@exemplo.com`;
  await supabase.from("member").insert({ email: guest, role: "curator" });
  page.on("dialog", (dialog) => dialog.accept());
  await signIn(page, "admin");

  await page.goto("/curadoria/cidades/nova");
  await page.getByLabel("Nome", { exact: true }).fill("Mossoró");
  await page.getByLabel("Endereço no site").fill(slug);
  await page.getByLabel("Fuso horário").selectOption("America/Fortaleza");
  await page.getByLabel("Coordenadas do centro").fill("-5.19, -37.34");
  await page.getByRole("button", { name: "Salvar Cidade" }).click();
  await expect(page.getByRole("status")).toHaveText("Cidade salva.", { timeout: 15_000 });

  const regions = page.getByRole("region", { name: "Regiões" });
  await regions.getByLabel("Incluir em Regiões").fill("Centro");
  await regions.getByRole("button", { name: "Incluir" }).click();
  await regions.getByLabel("Nome de Centro").fill("Zona Central");
  await regions.getByRole("button", { name: "Salvar Centro" }).click();
  await expect(regions.getByLabel("Nome de Zona Central")).toHaveValue("Zona Central", { timeout: 15_000 });
  await page.goto(`/${slug}`);
  await expect(page.getByRole("heading", { name: "Agenda cultural de Mossoró" })).toBeVisible();

  await page.goto("/curadoria/cidades");
  await page.goto(`/curadoria/cidades/${slug}`);
  await regions.getByRole("button", { name: "Excluir Zona Central" }).click();
  await expect(regions.getByLabel("Nome de Zona Central")).toBeHidden({ timeout: 15_000 });

  await page.goto("/curadoria/membros");
  await page.getByRole("button", { name: `Remover o acesso de ${guest}` }).click();
  await expect(page.getByText(guest)).toBeHidden({ timeout: 15_000 });
});

test("a Curator does not open the Admin's screens", async ({ page }) => {
  await signIn(page, "curator");
  for (const path of ["/curadoria/cidades", "/curadoria/cidades/nova", "/curadoria/cidades/natal", "/curadoria/categorias"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    await expect(page.getByRole("textbox")).toHaveCount(0);
  }
});
