import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

test("a Producer turns the monthly reminder off from the email, without signing in", async ({ page, request }) => {
  const email = `lembrete-${Date.now().toString(36)}@exemplo.com`;
  const { data } = await supabase.from("monthly_reminder").insert({ email }).select("token").single();
  const isOff = async () =>
    (await supabase.from("monthly_reminder").select("opted_out_at").eq("email", email).single()).data!.opted_out_at !== null;

  await page.goto(`/lembretes/desligar?codigo=${data!.token}`);
  // Opening the link is not enough: mail filters do it too.
  await expect(page.getByRole("status")).toContainText("Você recebe um e-mail por mês");
  expect(await isOff()).toBe(false);
  await page.getByRole("button", { name: "Desligar lembrete mensal" }).click();
  await expect(page.getByRole("status")).toContainText("está desligado");
  expect(await isOff()).toBe(true);
  await page.getByRole("button", { name: "Ligar de novo" }).click();
  await expect(page.getByRole("status")).toContainText("Você recebe um e-mail por mês");

  // The mail app's own button.
  const oneClick = await request.post(`/api/lembretes/desligar?codigo=${data!.token}`, {
    form: { "List-Unsubscribe": "One-Click" },
  });
  expect(oneClick.status()).toBe(204);
  expect(await isOff()).toBe(true);

  await page.goto("/lembretes/desligar?codigo=errado");
  await expect(page.getByText("Este link não vale mais")).toBeVisible();
  expect((await request.get("/api/cron/send-monthly-reminders")).status()).toBe(401);
  await supabase.from("monthly_reminder").delete().eq("email", email);
});
