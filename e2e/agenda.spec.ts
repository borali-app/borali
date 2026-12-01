import { expect, test } from "@playwright/test";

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
