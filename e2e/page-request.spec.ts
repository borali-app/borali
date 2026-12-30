import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { createCity, createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

async function signIn(page: Page, email: string) {
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
}

test("someone asks for a Producer's page, and the Curator lets them in", async ({ page, browser }) => {
  test.slow();
  // The limit is per day: running this again must not reach it.
  await supabase.from("rate_limit").delete().like("key", "pageRequest:%");
  const suffix = Date.now().toString(36);
  const [curator, guest] = [`curadoria-${suffix}@exemplo.com`, `pedido-${suffix}@exemplo.com`];
  const city = await createCity(supabase);
  await supabase.from("member").insert({ email: curator, role: "curator" });
  await supabase.from("member_city").insert({ email: curator, city_id: city.id });
  const { data: producer } = await supabase
    .from("producer")
    .insert({ city_id: city.id, name: `Maracatu ${suffix}` })
    .select("id")
    .single();
  const { id: event } = await createEvent(supabase, {
    city,
    title: "Cortejo",
    sessions: [{ start: new Date(Date.now() + 86_400_000).toISOString(), venue: "Ribeira" }],
  });
  await supabase
    .from("event_producer")
    .insert({ event_id: event, producer_id: producer!.id, city_id: city.id, position: 0 });

  const guestContext = await browser.newContext();
  const own = await guestContext.newPage();
  const ask = async (social: string) => {
    await own.getByLabel("Seu nome").fill("Ana");
    await own.getByLabel("Seu e-mail").fill(guest);
    await own.getByLabel("Uma rede social do Produtor").fill(social);
    const send = own.getByRole("button", { name: "Enviar pedido" });
    // Before the wait: clicking right after scrolling lands on the captcha's frame, still at its old place.
    await send.scrollIntoViewIfNeeded();
    // The answer of the Turnstile test key takes a while.
    await expect(send).toBeEnabled({ timeout: 20_000 });
    await send.click();
  };
  await own.goto(`/${city.slug}/produtores/${producer!.id}`);
  await own.getByRole("link", { name: "Peça para cuidar desta página" }).click();
  await expect(own.getByRole("heading", { name: `Cuidar da página de Maracatu ${suffix}` })).toBeVisible();
  await ask("maracatu");
  await expect(own.getByRole("alert").filter({ hasText: "@perfil" })).toBeVisible({ timeout: 15_000 });
  await ask("@maracatu");
  await expect(own.getByRole("status")).toContainText("Recebemos o seu pedido", { timeout: 15_000 });

  await own.goto(`/${city.slug}`);
  await own.getByRole("link", { name: "Peça uma página de Produtor cultural" }).click();
  await own.getByLabel("Nome do Produtor cultural").fill(`Falso ${suffix}`);
  await ask("https://exemplo.com/falso");
  await expect(own.getByRole("status")).toContainText("Recebemos o seu pedido", { timeout: 15_000 });

  page.on("dialog", (dialog) => dialog.accept());
  await signIn(page, curator);
  await page.getByRole("link", { name: "pedidos de página: 2" }).click();
  await page.getByRole("button", { name: `Recusar o pedido de ${guest} para Falso ${suffix}` }).click();
  await expect(page.getByRole("status")).toContainText("Pedido recusado", { timeout: 15_000 });
  await page.getByRole("button", { name: `Aprovar o pedido de ${guest} para Maracatu ${suffix}` }).click();
  await expect(page.getByRole("status")).toContainText(`${guest} já pode entrar`, { timeout: 15_000 });
  await expect(page.getByText("Nenhum pedido esperando.")).toBeVisible();

  await signIn(own, guest);
  await expect(own).toHaveURL("/produtor");
  await expect(own.getByText(`Maracatu ${suffix}`)).toBeVisible();
  await guestContext.close();
});
