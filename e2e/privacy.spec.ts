import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

async function signIn(page: Page, role: "admin" | "curator") {
  const email = `pessoa-${randomUUID()}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await expect(page.getByRole("heading", { name: "Suas Cidades" })).toBeVisible();
}

test("anyone reaches the privacy policy, and visiting leaves no cookies", async ({ page, context }) => {
  await page.goto("/natal");
  await page.getByRole("link", { name: "Política de privacidade" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Política de privacidade" })).toBeVisible();
  await expect(page).toHaveURL("/privacidade");
  await expect(page.getByRole("link", { name: "contato@eiborali.com.br" })).toBeVisible();
  expect(await context.cookies()).toEqual([]);
});

test("an Admin sees the metrics of each City", async ({ page }) => {
  await signIn(page, "admin");
  await page.getByRole("link", { name: "Métricas" }).click();
  const natal = page.getByRole("region", { name: "Natal", exact: true });
  await expect(natal.getByRole("table", { name: "Eventos publicados por semana" }).getByRole("row")).toHaveCount(9);
  await expect(natal.getByText("Inscrições de push ativas")).toBeVisible();
});

test("a Curator does not see the metrics", async ({ page }) => {
  await signIn(page, "curator");
  await expect(page.getByRole("link", { name: "Métricas" })).toBeHidden();
  await page.goto("/curadoria/metricas");
  await expect(page.getByRole("table")).toBeHidden();
  await expect(page.getByRole("region", { name: "Natal", exact: true })).toBeHidden();
});
