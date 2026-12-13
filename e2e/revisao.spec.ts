import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

const diaEmFortaleza = (dias: number) =>
  new Date(Date.now() + dias * 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });

const pngDeUmPixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

test("Curador aprova um Rascunho extraído de post e o Evento aparece na agenda", async ({ page }) => {
  const sufixo = Date.now().toString(36);
  const email = `revisora-${sufixo}@exemplo.com`;
  const { data: natal } = await supabase.from("cidade").select("id").eq("slug", "natal").single();
  await supabase.from("membro").insert({ email, papel: "curador" });
  await supabase.from("membro_cidade").insert({ email, cidade_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });

  const imagem = `E2E${sufixo}-flyer.png`;
  const { error: erroUpload } = await supabase.storage
    .from("posts")
    .upload(imagem, pngDeUmPixel, { contentType: "image/png" });
  expect(erroUpload).toBeNull();
  const { data: post } = await supabase
    .from("post_coletado")
    .insert({
      cidade_id: natal!.id,
      instagram_id: `E2E${sufixo}`,
      perfil: "coletivo_potiguar",
      link: `https://www.instagram.com/p/E2E${sufixo}/`,
      legenda: "Sarau de fim de ano no Beco da Lama!",
      imagem,
      status: "processado",
    })
    .select("id")
    .single();
  const tituloExtraido = `Sarau de fim de ano ${sufixo}`;
  await supabase.from("rascunho").insert({
    post_id: post!.id,
    cidade_id: natal!.id,
    titulo: tituloExtraido,
    descricao: "Poesia e música.",
    formato: "Sarau",
    categorias: ["Literatura"],
    local_texto: "Beco da Lama",
    sessoes: [{ inicio: `${diaEmFortaleza(1)}T19:00`, fim: null }],
  });

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await page.getByRole("link", { name: "Revisão" }).click();
  await page.getByRole("link", { name: tituloExtraido }).click();

  const original = page.getByRole("region", { name: "Post original" });
  await expect(original.getByRole("img", { name: "Flyer do post" })).toBeVisible();
  await expect(original).toContainText("Sarau de fim de ano no Beco da Lama!");
  await expect(page.getByLabel("Título")).toHaveValue(tituloExtraido);

  const titulo = `Sarau do Beco ${sufixo}`;
  await page.getByLabel("Título").fill(titulo);
  await page.getByRole("checkbox", { name: "Música" }).check();
  await page.getByLabel("Classificação indicativa").selectOption("Livre");
  await page.getByRole("button", { name: "Aprovar como novo Evento" }).click();

  await expect(page.getByRole("heading", { name: titulo })).toBeVisible();
  await expect(page.getByRole("img", { name: `Flyer de ${titulo}` })).toBeVisible();
  await expect(page.getByRole("link", { name: "@coletivo_potiguar" })).toHaveAttribute(
    "href",
    `https://www.instagram.com/p/E2E${sufixo}/`,
  );
  await expect(page.getByText("Classificação: livre")).toBeVisible();

  await page.goto("/natal");
  const sessao = page.getByRole("listitem").filter({ hasText: titulo });
  await expect(sessao).toContainText("19:00");
  await expect(sessao).toContainText("Beco da Lama");
});
