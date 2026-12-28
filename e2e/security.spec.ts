import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

/** Uses up the limit of an action, for the key the app would count. */
async function useUpLimit(action: string, subject: string) {
  const hash = createHmac("sha256", process.env.SUPABASE_SECRET_KEY!).update(subject).digest("hex");
  const row = { key: `${action}:${hash}`, window_started_at: new Date().toISOString(), hits: 1000 };
  const { error } = await supabase.from("rate_limit").insert(row);
  expect(error).toBeNull();
}

/** Its own address, so that running the tests again does not add up to the limit. */
async function comeFrom(page: Page, ip: string) {
  await page.route("**/entrar", (route) =>
    route.continue({ headers: { ...route.request().headers(), "x-real-ip": ip } }),
  );
}

function collectViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Permissions policy/i.test(message.text())) violations.push(message.text());
  });
  return violations;
}

test("every route has the security headers", async ({ request }) => {
  for (const path of ["/natal", "/entrar", "/curadoria", "/nao-existe", "/api/cron/keep-alive", "/serwist/sw.js"]) {
    const headers = (await request.get(path, { maxRedirects: 0 })).headers();
    expect(headers["content-security-policy"], path).toContain("default-src 'self'");
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"], path).toContain("camera=()");
  }
});

test("the policy lets the flyer through, also when the service worker fetches it", async ({ page }) => {
  const violations = collectViolations(page);
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  const name = `csp-${Date.now()}.png`;
  const image = await sharp({ create: { width: 40, height: 50, channels: 3, background: "red" } }).png().toBuffer();
  await supabase.storage.from("flyers").upload(name, image, { contentType: "image/png" });
  const title = `Com flyer ${name}`;
  const { id } = await createEvent(supabase, {
    city: natal!,
    title,
    imageUrl: supabase.storage.from("flyers").getPublicUrl(name).data.publicUrl,
    sessions: [{ start: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), venue: "Ribeira" }],
  });
  const width = () =>
    page.getByRole("img", { name: `Flyer de ${title}` }).evaluate((flyer: HTMLImageElement) => flyer.naturalWidth);

  await page.goto(`/natal/eventos/${id}`);
  await expect.poll(width).toBe(40);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  // A new address, so that the image comes through the service worker and not from the cache.
  await page.evaluate(() => {
    const flyer = document.querySelector<HTMLImageElement>("img.flyer")!;
    flyer.src += "?again";
  });
  await expect.poll(width).toBe(40);
  expect(violations).toEqual([]);
});

test("signing in goes through Turnstile", async ({ page }) => {
  const violations = collectViolations(page);
  await comeFrom(page, randomUUID());
  await page.goto("/entrar");
  const send = page.getByRole("button", { name: "Receber link de acesso" });
  await expect(send).toBeEnabled({ timeout: 20_000 });
  await page.getByLabel("E-mail").fill(`ninguem-${Date.now()}@exemplo.com`);
  await send.click();
  // Supabase Auth accepted the captcha: the refusal is the invite's.
  await expect(page.getByText("Este e-mail não foi convidado.")).toBeVisible();

  // The first token is spent; the form gets another one by itself.
  await expect(send).toBeEnabled({ timeout: 20_000 });
  await page.route(/\/auth\/v1\/authorize/, (route) => route.fulfill({ body: "Google" }));
  await page.getByRole("button", { name: "Entrar com Google" }).click();
  await page.waitForURL(/\/auth\/v1\/authorize\?provider=google/);
  expect(violations).toEqual([]);
});

test("above the limit, signing in is refused before Supabase or Google", async ({ page }) => {
  const ip = randomUUID();
  await useUpLimit("signIn", ip);
  await comeFrom(page, ip);
  await page.goto("/entrar");
  const send = page.getByRole("button", { name: "Receber link de acesso" });
  await expect(send).toBeEnabled({ timeout: 20_000 });
  await page.getByLabel("E-mail").fill(`ninguem-${Date.now()}@exemplo.com`);
  await send.click();
  // Not the invite's refusal, which would come from Supabase.
  await expect(page.getByText(/Muitas tentativas em pouco tempo\. Tente de novo em 1\d minutos\./)).toBeVisible();

  await expect(send).toBeEnabled({ timeout: 20_000 });
  await page.getByRole("button", { name: "Entrar com Google" }).click();
  await expect(page).toHaveURL(/\/entrar\?erro=limite/);
  await expect(page.getByText("Muitas tentativas em pouco tempo. Espere 15 minutos e tente de novo.")).toBeVisible();
});

test("above the limit, a Curator gets no Venue search nor extraction", async ({ page }) => {
  const email = `curador-${randomUUID()}@exemplo.com`;
  const { data: natal } = await supabase.from("city").select("id").eq("slug", "natal").single();
  await supabase.from("member").insert({ email, role: "curator" });
  await supabase.from("member_city").insert({ email, city_id: natal!.id });
  await supabase.auth.admin.createUser({ email, email_confirm: true });
  const { data: link } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  await useUpLimit("venueSearch", email);
  await useUpLimit("extraction", email);

  await page.goto(`/auth/confirmar?token_hash=${link.properties!.hashed_token}&type=magiclink`);
  await page.getByRole("link", { name: "criar Evento" }).click();
  await page.getByLabel("Buscar Local").fill("Teatro");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page.getByText(/Muitas tentativas em pouco tempo/)).toBeVisible();
  // Without a Google key here, a search that got through would say that it failed.
  await expect(page.getByText("A busca no Google falhou")).toBeHidden();

  const code = `limite${Date.now()}`;
  await page.goto("/curadoria/posts/novo?cidade=natal");
  await page.locator('input[name="link"]').fill(`https://www.instagram.com/p/${code}/`);
  await page.locator('input[name="profile"]').fill("@agenda");
  await page.getByRole("button", { name: "Extrair Rascunhos" }).click();
  await expect(page.getByText(/Muitas tentativas em pouco tempo/)).toBeVisible();
  expect((await supabase.from("collected_post").select("id").eq("instagram_id", code)).data).toEqual([]);
});

test("the old address leads to the same page on the domain, except for the scheduled jobs", async ({ request }) => {
  const get = (path: string, host = "borali-pied.vercel.app") =>
    request.get(path, { headers: { host }, maxRedirects: 0 });
  for (const path of ["/", "/natal/eventos/4", "/natal?quando=hoje&categoria=circo"]) {
    const response = await get(path);
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(`https://www.eiborali.com.br${path}`);
  }
  expect((await get("/api/cron/send-reminders")).status()).toBe(401);
  expect((await get("/serwist/sw.js")).status()).toBe(200);
  expect((await get("/natal", "borali-git-x.vercel.app")).status()).toBe(200);
});
