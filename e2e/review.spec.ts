import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

const dayInFortaleza = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });

const onePixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

test("a Curator approves a Draft extracted from a post and the Event shows up in the agenda", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const email = `revisora-${suffix}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });

  const image = `E2E${suffix}-flyer.png`;
  const { error: uploadError } = await supabase.storage
    .from("posts")
    .upload(image, onePixelPng, { contentType: "image/png" });
  expect(uploadError).toBeNull();
  const { data: post } = await supabase
    .from("collected_post")
    .insert({
      city_id: natal!.id,
      instagram_id: `E2E${suffix}`,
      profile: "coletivo_potiguar",
      link: `https://www.instagram.com/p/E2E${suffix}/`,
      caption: "Sarau de fim de ano no Beco da Lama!",
      images: [image],
      status: "processed",
    })
    .select("id")
    .single();
  const extractedTitle = `Sarau de fim de ano ${suffix}`;
  await supabase.from("draft").insert({
    post_id: post!.id,
    city_id: natal!.id,
    title: extractedTitle,
    description: "Poesia e música.",
    format: "Sarau",
    categories: ["Literatura"],
    venue_text: "Beco da Lama",
    sessions: [{ start: `${dayInFortaleza(1)}T19:00`, end: null }],
  });

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await page.getByRole("link", { name: "Revisão" }).click();
  await page.getByRole("link", { name: extractedTitle }).click();

  const original = page.getByRole("region", { name: "Post original" });
  await expect(original.getByRole("img", { name: "Flyer do post" })).toBeVisible();
  await expect(original).toContainText("Sarau de fim de ano no Beco da Lama!");
  await expect(page.getByLabel("Título")).toHaveValue(extractedTitle);

  const title = `Sarau do Beco ${suffix}`;
  await page.getByLabel("Título").fill(title);
  await page.getByRole("checkbox", { name: "Música" }).check();
  await page.getByLabel("Classificação indicativa").selectOption("Livre");
  await page.getByRole("button", { name: "Aprovar como novo Evento" }).click();

  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("img", { name: `Flyer de ${title}` })).toBeVisible();
  await expect(page.getByRole("link", { name: "@coletivo_potiguar" })).toHaveAttribute(
    "href",
    `https://www.instagram.com/p/E2E${suffix}/`,
  );
  await expect(page.getByText("Classificação: livre")).toBeVisible();

  await page.goto("/natal");
  const session = page.getByRole("listitem").filter({ hasText: title });
  await expect(session).toContainText("19:00");
  await expect(session).toContainText("Beco da Lama");
});

test("a Curator applies a Draft as an Update to the suggested Event, changing only what was checked", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const email = `atualizadora-${suffix}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  const { data: format } = await supabase.from("format").select("id").eq("name", "Show").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });

  const title = `Coco de roda ${suffix}`;
  const { data: event } = await supabase
    .from("event")
    .insert({ city_id: natal!.id, format_id: format!.id, title })
    .select("id")
    .single();
  await supabase.from("session").insert({
    event_id: event!.id,
    starts_at: `${dayInFortaleza(1)}T19:00:00-03:00`,
    venue_text: "Beco da Lama",
  });
  const { data: post } = await supabase
    .from("collected_post")
    .insert({
      city_id: natal!.id,
      instagram_id: `ATU${suffix}`,
      profile: "beco_da_lama",
      link: `https://www.instagram.com/p/ATU${suffix}/`,
      caption: "Mudou o horário!",
      status: "processed",
    })
    .select("id")
    .single();
  const { data: draft } = await supabase
    .from("draft")
    .insert({
      post_id: post!.id,
      city_id: natal!.id,
      title: `NOVO HORÁRIO Coco de roda ${suffix}`,
      venue_text: "Beco da Lama",
      sessions: [{ start: `${dayInFortaleza(1)}T21:30`, end: null }],
    })
    .select("id")
    .single();

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await expect(page.getByText(`Você entrou como ${email}`)).toBeVisible();
  await page.goto(`/curadoria/revisao/${draft!.id}`);
  const suggestion = page
    .getByRole("region", { name: "Eventos já publicados" })
    .getByRole("listitem")
    .filter({ hasText: title });
  await expect(suggestion.getByRole("button", { name: "É duplicata" })).toBeVisible();
  await suggestion.getByRole("link", { name: "Usar como Atualização" }).click();

  // Next keeps the previous screen in the DOM, hidden.
  const start = page.getByRole("region", { name: "Atualização" }).getByLabel("Início da Sessão 1");
  await page.getByRole("button", { name: "Aplicar Atualização" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Marque ao menos uma mudança" })).toBeVisible();
  await expect(start).toBeDisabled();
  await page.getByRole("checkbox", { name: "Mudar as Sessões" }).check();
  await expect(start).toHaveValue(`${dayInFortaleza(1)}T21:30`);
  await page.getByRole("button", { name: "Aplicar Atualização" }).click();

  await expect(page).toHaveURL(`/natal/eventos/${event!.id}`);
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await expect(page.getByRole("article")).toContainText("21:30");
  await expect(page.getByRole("article")).toContainText("Beco da Lama");
  await expect(page.getByRole("article")).not.toContainText("19:00");
  await expect(page.getByRole("link", { name: "@beco_da_lama" })).toBeVisible();
});

test("a Curator pastes a carousel and reviews a Draft next to the image it came from", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const email = `carrossel-${suffix}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  // Noise barely compresses: together, the originals are above what Vercel accepts.
  const [width, height] = [1200, 1500];
  const slides = await Promise.all(
    [1, 2, 3].map(async (number) => ({
      name: `slide-${number}.png`,
      mimeType: "image/png",
      buffer: await sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } }).png().toBuffer(),
    })),
  );
  expect(slides.reduce((total, slide) => total + slide.buffer.length, 0)).toBeGreaterThan(4.5 * 1024 * 1024);

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await expect(page.getByText(`Você entrou como ${email}`)).toBeVisible();
  await page.goto("/curadoria/posts/novo?cidade=natal");
  await page.getByLabel("Link do post").fill(`https://www.instagram.com/p/CAR${suffix}/?img_index=1`);
  await page.getByLabel("Perfil que publicou (@)").fill("@agenda_potiguar");
  await page.getByLabel("Imagens do post").setInputFiles(slides);
  await page.getByRole("button", { name: "Extrair Rascunhos" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "A chave do Gemini não está configurada" })).toBeVisible({ timeout: 15_000 });
  // The reason also stays next to the Post.
  await expect(page.getByText(/A última extração falhou\. A chave do Gemini/).first()).toBeVisible();

  const { data: post } = await supabase
    .from("collected_post")
    .select("id, images")
    .eq("instagram_id", `CAR${suffix}`)
    .single();
  expect(post!.images).toHaveLength(3);
  const { data: draft } = await supabase
    .from("draft")
    .insert({ post_id: post!.id, city_id: natal!.id, title: `Cortejo ${suffix}`, image_index: 2 })
    .select("id")
    .single();
  await page.goto(`/curadoria/revisao/${draft!.id}`);

  const original = page.getByRole("region", { name: "Post original" });
  await expect(original.getByRole("img", { name: "Flyer do post" })).toHaveAttribute(
    "src",
    new RegExp(post!.images[2].replace(".", "\\.")),
  );
  await original.getByText("Outras 2 imagens do post").click();
  const others = original.getByRole("img", { name: /Outra imagem do post/ });
  await expect(others).toHaveCount(2);
  await expect
    .poll(() => others.first().evaluate((image: HTMLImageElement) => image.naturalWidth), { timeout: 10_000 })
    .toBe(1080);
});

test("a Curator rejects at once the Drafts that are over", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const email = `rejeita-${suffix}@exemplo.com`;
  // A City of its own: the button marks every Draft that is over.
  const { data: city } = await supabase
    .from("city")
    .insert({ slug: `city-${randomUUID()}`, name: `Cidade ${suffix}`, time_zone: "America/Fortaleza" })
    .select("id")
    .single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: city!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: post } = await supabase
    .from("collected_post")
    .insert({ city_id: city!.id, instagram_id: `REJ${suffix}`, profile: "agenda", status: "processed" })
    .select("id")
    .single();
  const draft = (title: string, days: number) => ({
    post_id: post!.id,
    city_id: city!.id,
    title,
    description: "",
    categories: [],
    sessions: [{ start: `${dayInFortaleza(days)}T19:00`, end: null }],
  });
  const { error } = await supabase.from("draft").insert([draft("Ontem", -1), draft("Anteontem", -2), draft("Amanhã", 1)]);
  expect(error).toBeNull();

  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await page.getByRole("link", { name: "Revisão" }).click();
  await page.getByRole("button", { name: "Marcar os que já passaram (2)" }).click();
  await expect(page.getByRole("checkbox", { name: "Marcar Amanhã" })).not.toBeChecked();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Rejeitar marcados (2)" }).click();

  await expect(page.getByText("2 Rascunhos rejeitados.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rascunhos (1)" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Amanhã" })).toBeVisible();
});
