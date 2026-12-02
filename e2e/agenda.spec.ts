import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { criarEvento } from "../src/testes/agenda-de-teste";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

test("público abre a agenda de Natal, que funciona como PWA", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL("/natal");
  await expect(page.getByRole("heading", { name: "Agenda cultural de Natal" })).toBeVisible();

  const manifesto = await page.request.get("/manifest.webmanifest");
  expect(await manifesto.json()).toMatchObject({ name: "Borali", lang: "pt-BR" });

  await page.waitForFunction(async () => {
    const registro = await navigator.serviceWorker.ready;
    return registro.active?.state === "activated";
  });
});

test("público vê um Evento na agenda de Natal e abre a página dele", async ({ page }) => {
  const { data: natal } = await supabase.from("cidade").select("id, slug").eq("slug", "natal").single();
  const titulo = `Forró na Ribeira ${Date.now()}`;
  const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await criarEvento(supabase, {
    cidade: natal!,
    titulo,
    descricao: "Forró pé de serra a noite toda.",
    imagemUrl: "https://exemplo.com/forro.jpg",
    formato: "Festa",
    categorias: ["Música", "Dança"],
    sessoes: [{ inicio: amanha.toISOString(), local: { nome: "Largo da Rua Chile", municipio: "Natal" } }],
  });

  await page.goto("/natal");
  const item = page.getByRole("listitem").filter({ hasText: titulo });
  await expect(item).toContainText("Largo da Rua Chile, Natal");
  await expect(item).toContainText("Festa · Dança, Música · Confirmado");

  await item.getByRole("link", { name: titulo }).click();

  await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
  await expect(page.getByText("Forró pé de serra a noite toda.")).toBeVisible();
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", titulo);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://exemplo.com/forro.jpg");
  const dados = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(dados[0]).toMatchObject({
    "@type": "Event",
    name: titulo,
    startDate: amanha.toISOString(),
    location: { "@type": "Place", name: "Largo da Rua Chile" },
  });
});
