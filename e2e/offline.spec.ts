import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

async function createUpcoming() {
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  const title = `Offline ${randomUUID().slice(0, 8)}`;
  const start = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
  return { title, ...(await createEvent(supabase, { city: natal!, title, sessions: [{ start, venue: "Ribeira" }] })) };
}

/** Until then, pages come straight from the network. */
const serviceWorkerInControl = (page: Page) =>
  expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);

const hasCopy = (page: Page, path: string) =>
  expect
    .poll(() => page.evaluate(async (path) => !!(await caches.match(path)), path), { timeout: 15_000 })
    .toBe(true);

test("without a connection, the agenda and the saved Event open and tell how old they are", async ({ page, context }) => {
  const event = await createUpcoming();
  const other = await createUpcoming();
  await page.goto("/natal");
  await expect(page.getByText("sem conexão")).toBeHidden();
  await serviceWorkerInControl(page);
  await hasCopy(page, "/natal");
  // Through a link, which the service worker does not see as a page.
  await page.getByRole("link", { name: event.title }).click();
  await page.getByRole("button", { name: "Salvar Evento" }).click();
  await hasCopy(page, `/natal/eventos/${event.id}`);
  await hasCopy(page, "/natal/salvos");
  await page.goto("/natal/salvos");
  await expect(page.getByRole("link", { name: event.title })).toBeVisible();

  await context.setOffline(true);
  const notice = page.getByText(/Você está sem conexão\. Esta página foi guardada em .* e pode estar desatualizada\./);

  await page.goto("/natal");
  await expect(notice).toBeVisible();
  await expect(page.getByRole("link", { name: event.title })).toBeVisible();
  // Filters need the server: the whole agenda is better than nothing.
  await page.goto("/natal?preco=gratuito");
  await expect(page.getByRole("link", { name: event.title })).toBeVisible();

  await page.getByRole("link", { name: event.title }).click();
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await expect(page.getByText(/Você está sem conexão/)).toBeVisible();
  await page.reload();
  await expect(notice).toBeVisible();
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();

  await page.goto("/natal/salvos");
  await expect(page.getByRole("link", { name: event.title })).toBeVisible();

  // Never opened.
  await page.goto(`/natal/eventos/${other.id}`);
  await expect(page.getByRole("heading", { name: "Sem conexão" })).toBeVisible();
  await page.getByRole("link", { name: event.title }).click();
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();

  // A copy is replaced by the page itself as soon as the connection comes back.
  await expect(page.getByText(/Você está sem conexão/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/sem conexão/)).toBeHidden();
  await page.getByRole("button", { name: "Remover dos salvos" }).click();
  await expect
    .poll(() => page.evaluate(async (path) => !!(await caches.match(path, { cacheName: "saved-pages" })), `/natal/eventos/${event.id}`))
    .toBe(false);
});

test("the pages of signed-in members are not kept", async ({ page, context }) => {
  await page.goto("/natal");
  await serviceWorkerInControl(page);
  await hasCopy(page, "/natal");
  await page.goto("/entrar");
  await context.setOffline(true);
  await page.goto("/entrar");
  await expect(page.getByRole("heading", { name: "Sem conexão" })).toBeVisible();
});
