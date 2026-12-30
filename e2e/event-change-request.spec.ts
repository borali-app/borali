import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

async function signIn(page: Page, email: string) {
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
}

const day = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });

test("a Producer asks for a change, the Curator applies it, and once verified it takes effect at once", async ({ page, browser }) => {
  test.slow();
  const suffix = Date.now().toString(36);
  const [curator, guest] = [`curadoria-mudanca-${suffix}@exemplo.com`, `mudanca-${suffix}@exemplo.com`];
  const title = `Ciranda ${suffix}`;
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  await supabase.from("member").insert({ email: curator, role: "curator" });
  await supabase.from("member_city").insert({ email: curator, city_id: natal!.id });
  const { data: producer } = await supabase
    .from("producer")
    .insert({ city_id: natal!.id, name: `Ciranda Produções ${suffix}` })
    .select("id")
    .single();
  await supabase.from("producer_account").insert({ producer_id: producer!.id, email: guest });
  const { id } = await createEvent(supabase, {
    city: natal!,
    title,
    sessions: [{ start: `${day(8)}T22:00:00Z`, venue: "Beco da Lama" }],
  });
  await supabase.from("event_producer").insert({ event_id: id, producer_id: producer!.id, city_id: natal!.id, position: 1 });

  await signIn(page, guest);
  await page.getByRole("link", { name: `mudar ${title}` }).click();
  await page.getByRole("checkbox", { name: "Mudar as Sessões" }).check();
  await expect(page.getByLabel("Início da Sessão 1")).toHaveValue(`${day(8)}T19:00`);
  await page.getByLabel("Início da Sessão 1").fill(`${day(8)}T21:15`);
  await page.getByRole("checkbox", { name: "Mudar o contato" }).check();
  await page.getByLabel(/^Contato/).fill("(84) 98888-0000");
  await page.getByRole("checkbox", { name: "Li e aceito" }).check();
  await page.getByRole("button", { name: "Enviar mudanças para Revisão" }).click();
  await expect(page.getByRole("status")).toContainText("Mudanças enviadas", { timeout: 20_000 });
  await expect(page.getByRole("listitem").filter({ hasText: `Mudança em ${title}` })).toContainText("em Revisão");

  const curatorContext = await browser.newContext();
  const review = await curatorContext.newPage();
  await signIn(review, curator);
  await review.goto("/curadoria/revisao?cidade=natal");
  await expect(review.getByRole("listitem").filter({ hasText: title })).toContainText("Mudança pedida por");
  await review.getByRole("link", { name: title }).click();
  await expect(review.getByRole("heading", { name: "Atualizar Evento" })).toBeVisible();
  await expect(review.getByRole("checkbox", { name: "Mudar as Sessões" })).toBeChecked();
  await expect(review.getByLabel("Início da Sessão 1")).toHaveValue(`${day(8)}T21:15`);
  await expect(review.getByRole("checkbox", { name: "Mudar o título" })).not.toBeChecked();
  await review.getByRole("checkbox", { name: "Mudar o contato" }).uncheck();
  await review.getByRole("button", { name: "Aplicar Atualização" }).click();
  await expect(review.getByRole("heading", { name: title })).toBeVisible({ timeout: 20_000 });
  await expect(review.getByText("21:15").first()).toBeVisible();
  await expect(review.getByText("98888-0000")).toHaveCount(0);
  await curatorContext.close();

  await supabase.from("producer").update({ verified: true }).eq("id", producer!.id);
  await page.goto("/produtor");
  await expect(page.getByRole("listitem").filter({ hasText: `Mudança em ${title}` })).toContainText("aceita");
  await page.getByRole("link", { name: `mudar ${title}` }).click();
  await page.getByRole("checkbox", { name: "Mudar o Status" }).check();
  await page.getByLabel("Status do Evento").selectOption("Cancelado");
  await page.getByRole("checkbox", { name: "Li e aceito" }).check();
  const messages: string[] = [];
  page.once("dialog", (dialog) => (messages.push(dialog.message()), dialog.dismiss()));
  await page.getByRole("button", { name: "Publicar mudanças" }).click();
  expect(messages[0]).toContain("pode receber um aviso");
  await expect(page.getByRole("heading", { name: "Mudar Evento" })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Publicar mudanças" }).click();
  await expect(page.getByRole("status")).toContainText("Mudanças publicadas", { timeout: 20_000 });
  await page.goto(`/natal/eventos/${id}`);
  await expect(page.getByText("Cancelado").first()).toBeVisible();
});
