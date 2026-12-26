import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

test("a Curator edits a published Event, takes it down and puts it back", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const email = `edita-${suffix}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const title = `Cortejo ${suffix}`;
  const { id } = await createEvent(supabase, {
    city: natal!,
    title,
    sessions: [{ start: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), venue: "Beco da Lama" }],
  });

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await page.getByRole("link", { name: "editar Eventos" }).click();
  await page.getByLabel(/^Buscar pelo nome/).fill(suffix);
  await page.getByRole("button", { name: "Buscar" }).click();
  await page.getByRole("link", { name: title }).click();

  await page.getByRole("checkbox", { name: "Mudar o Status" }).check();
  await page.getByLabel("Status do Evento").selectOption("Adiado");
  await page.getByRole("checkbox", { name: "Mudar a imagem do Evento" }).check();
  await page.getByLabel(/^Flyer/).setInputFiles({
    name: "flyer.png",
    mimeType: "image/png",
    buffer: await sharp({ create: { width: 400, height: 500, channels: 3, background: "blue" } }).png().toBuffer(),
  });
  await page.getByRole("button", { name: "Salvar mudanças" }).click();

  await expect(page).toHaveURL(`/natal/eventos/${id}`);
  await expect(page.getByRole("article").getByText("Adiado")).toBeVisible();
  const flyer = page.getByRole("img", { name: `Flyer de ${title}` });
  await expect.poll(() => flyer.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(400);
  await page.goto("/natal");
  await expect(page.getByRole("listitem").filter({ hasText: title })).toContainText("Adiado");

  await page.goto(`/curadoria/eventos/${id}`);
  await page.getByRole("button", { name: "Retirar do ar" }).click();
  await expect(page.getByText("O público não vê este Evento.")).toBeVisible();
  await page.goto("/natal");
  await expect(page.getByRole("heading", { name: "Agenda cultural de Natal" })).toBeVisible();
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
  await page.goto(`/natal/eventos/${id}`);
  await expect(page.getByText("Beco da Lama")).toHaveCount(0);
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(0);

  await page.goto(`/curadoria/eventos/${id}`);
  await page.getByRole("button", { name: "Colocar de volta no ar" }).click();
  await expect(page.getByText("No ar:")).toBeVisible();
  await page.goto(`/natal/eventos/${id}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
});
