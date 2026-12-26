import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

test("a Curator registers a Producer in an Event, and the public opens their page", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const email = `produtor-${suffix}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const day = 24 * 60 * 60 * 1000;
  const [next, past] = await Promise.all(
    [1, -30].map((days) =>
      createEvent(supabase, {
        city: natal!,
        title: `${days > 0 ? "Futuro" : "Passado"} ${suffix}`,
        sessions: [{ start: new Date(Date.now() + days * day).toISOString(), venue: "Beco da Lama" }],
      }),
    ),
  );

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await expect(page.getByText(`Você entrou como ${email}`)).toBeVisible();
  const name = `Coco ${suffix}`;
  const producer = page.getByRole("combobox", { name: "Produtor 1" });
  await page.goto(`/curadoria/eventos/${next.id}`);
  await page.getByRole("checkbox", { name: "Mudar os Produtores culturais" }).check();
  await producer.selectOption("Cadastrar um novo…");
  await page.getByLabel("Nome do Produtor 1").fill(name);
  await page.getByLabel(/^Redes do Produtor 1/).fill("@coco\njavascript:alert(1)");
  await page.getByRole("button", { name: "Adicionar Produtor" }).click();
  await page.getByRole("combobox", { name: "Produtor 2" }).selectOption("Cadastrar um novo…");
  await page.getByLabel("Nome do Produtor 2").fill(`Boi ${suffix}`);
  await page.getByRole("button", { name: "Salvar mudanças" }).click();
  await expect(page).toHaveURL(`/natal/eventos/${next.id}`);
  await expect(page.getByText("Produtores culturais:")).toHaveText(`Produtores culturais: ${name}, Boi ${suffix}`);

  await page.goto(`/curadoria/eventos/${past.id}`);
  await page.getByRole("checkbox", { name: "Mudar os Produtores culturais" }).check();
  await producer.selectOption(name);
  await page.getByRole("button", { name: "Salvar mudanças" }).click();
  await expect(page).toHaveURL(`/natal/eventos/${past.id}`);

  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByRole("region", { name: "Próximos eventos" }).getByRole("link")).toHaveText([`Futuro ${suffix}`]);
  await expect(page.getByRole("region", { name: "Eventos encerrados" }).getByRole("link")).toHaveText([`Passado ${suffix}`]);
  await expect(page.getByRole("link", { name: "@coco" })).toHaveAttribute("href", "https://www.instagram.com/coco/");
  // Only http(s) becomes a link.
  await expect(page.getByText("javascript:alert(1)")).toBeVisible();
  await expect(page.getByRole("link", { name: "javascript:alert(1)" })).toHaveCount(0);
  const publicUrl = page.url();

  await page.goto("/curadoria/produtores?cidade=natal");
  await page.getByRole("link", { name }).click();
  await page.getByLabel("Produtora (opcional)").fill("Zambê Produções");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Produtor cultural salvo.")).toBeVisible();
  await page.goto(publicUrl);
  await expect(page.getByText("Produtora: Zambê Produções")).toBeVisible();
});
