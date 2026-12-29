import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

async function signIn(page: Page, email: string) {
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
}

test("a Curator invites whoever takes care of a Producer's page, who edits it without reaching the Curation", async ({
  page,
  browser,
}) => {
  const suffix = Date.now().toString(36);
  const [curator, guest] = [`curadoria-${suffix}@exemplo.com`, `conta-${suffix}@exemplo.com`];
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email: curator, role: "curator" });
  await supabase.from("member_city").insert({ email: curator, city_id: natal!.id });
  const { data: producer } = await supabase
    .from("producer")
    .insert({ city_id: natal!.id, name: `Maracatu ${suffix}` })
    .select("id")
    .single();

  await signIn(page, curator);
  await expect(page.getByText(`Você entrou como ${curator}`)).toBeVisible();
  await page.goto(`/curadoria/produtores/${producer!.id}`);
  await page.getByLabel("E-mail").fill(guest);
  await page.getByRole("button", { name: "Convidar" }).click();
  await expect(page.getByRole("button", { name: `Remover o acesso de ${guest}` })).toBeVisible({ timeout: 15_000 });

  const guestContext = await browser.newContext();
  const own = await guestContext.newPage();
  await signIn(own, guest);
  await expect(own.getByRole("heading", { name: "Suas páginas de Produtor cultural" })).toBeVisible();
  await expect(own).toHaveURL("/produtor");
  await own.getByRole("link", { name: "editar" }).click();
  await own.getByLabel("Produtora (opcional)").fill("Nação Exemplo");
  await own.getByRole("button", { name: "Salvar" }).click();
  await expect(own.getByRole("status")).toHaveText("Página salva.", { timeout: 15_000 });
  await own.goto("/curadoria");
  await expect(own).toHaveURL("/entrar?erro=sem-acesso");

  // Nothing of these screens stays on the device after "Sair".
  await own.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await own.goto("/produtor");
  await own.reload();
  await expect(own.getByText(`Maracatu ${suffix}`)).toBeVisible();
  const kept = await own.evaluate(async () => {
    const caches_ = await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).keys()));
    return caches_.flat().map(({ url }) => new URL(url).pathname);
  });
  expect(kept.length).toBeGreaterThan(0);
  expect(kept.filter((path) => path.startsWith("/produtor"))).toEqual([]);

  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: `Remover o acesso de ${guest}` }).click();
  await expect(page.getByRole("button", { name: `Remover o acesso de ${guest}` })).toBeHidden({ timeout: 15_000 });
  await own.goto("/produtor");
  await expect(own).toHaveURL("/entrar?erro=sem-acesso");
  await guestContext.close();
});
