import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { devices, expect, test, type Page } from "@playwright/test";
import { createEvent } from "../src/testing/test-agenda";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

async function createSavableEvent() {
  const { data: natal } = await supabase.from("city").select("id, slug").eq("slug", "natal").single();
  const title = `Para salvar ${randomUUID().slice(0, 8)}`;
  const start = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  return { title, ...(await createEvent(supabase, { city: natal!, title, sessions: [{ start, venue: "Ribeira" }] })) };
}

/** Chromium for tests has no push service: replaces only the browser's side of it. */
async function fakePush(page: Page, answer: NotificationPermission) {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const keys = { p256dh: randomBytes(65).toString("base64url"), auth: randomBytes(16).toString("base64url") };
  await page.addInitScript(
    ({ endpoint, keys, answer }) => {
      const store = sessionStorage;
      Object.defineProperty(Notification, "permission", { get: () => store.getItem("permission") ?? "default" });
      Notification.requestPermission = async () => {
        store.setItem("asked", String(Number(store.getItem("asked") ?? 0) + 1));
        store.setItem("permission", answer);
        return answer;
      };
      const subscription = {
        endpoint,
        toJSON: () => ({ endpoint, keys }),
        unsubscribe: async () => {
          store.removeItem("subscribed");
          return true;
        },
      } as unknown as PushSubscription;
      PushManager.prototype.getSubscription = async () => (store.getItem("subscribed") ? subscription : null);
      PushManager.prototype.subscribe = async () => {
        store.setItem("subscribed", "1");
        return subscription;
      };
    },
    { endpoint, keys, answer },
  );
  return {
    asked: () => page.evaluate(() => Number(sessionStorage.getItem("asked") ?? 0)),
    stored: async () => {
      const { data } = await supabase
        .from("push_subscription")
        .select("city(slug), push_subscription_event(event_id), push_subscription_category(category(name))")
        .eq("endpoint", endpoint)
        .maybeSingle();
      return data;
    },
  };
}

test("saves an Event, follows a Category and turns notifications off, without an account", async ({ page }) => {
  const push = await fakePush(page, "granted");
  const event = await createSavableEvent();

  await page.goto("/natal");
  await page.getByRole("link", { name: event.title }).click();
  const save = page.getByRole("button", { name: "Salvar Evento" });
  await expect(save).toBeVisible();
  expect(await push.asked()).toBe(0);
  await save.click();
  await expect(page.getByRole("button", { name: "Remover dos salvos" })).toBeVisible();
  await expect.poll(push.stored).toMatchObject({
    city: { slug: "natal" },
    push_subscription_event: [{ event_id: event.id }],
    push_subscription_category: [],
  });

  await page.getByRole("link", { name: "Salvos", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: event.title })).toBeVisible();
  await expect(page.getByText("As notificações estão ativadas neste aparelho.")).toBeVisible();
  await page.getByRole("checkbox", { name: "Circo" }).check();
  await expect.poll(push.stored).toMatchObject({ push_subscription_category: [{ category: { name: "Circo" } }] });
  expect(await push.asked()).toBe(1);

  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Circo" })).toBeChecked();
  await page.getByRole("button", { name: "Desativar notificações" }).click();
  await expect(page.getByText("As notificações estão desativadas neste aparelho.")).toBeVisible();
  expect(await push.stored()).toBeNull();

  // Still on the device, and removing it does not turn notifications back on.
  await page.getByRole("button", { name: `Remover ${event.title} dos salvos` }).click();
  await expect(page.getByText("Você ainda não salvou nenhum Evento.")).toBeVisible();
  expect(await push.stored()).toBeNull();
  const width = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(width).toBe(0);
});

test("whoever refuses notifications still saves, and is not asked again", async ({ page }) => {
  const push = await fakePush(page, "denied");
  const [one, other] = [await createSavableEvent(), await createSavableEvent()];
  for (const event of [one, other]) {
    await page.goto(`/natal/eventos/${event.id}`);
    await page.getByRole("button", { name: "Salvar Evento" }).click();
    await expect(page.getByRole("button", { name: "Remover dos salvos" })).toBeVisible();
  }
  await page.goto("/natal/salvos");
  await expect(page.getByRole("listitem").filter({ hasText: /Para salvar/ })).toHaveCount(2);
  await expect(page.getByText("As notificações do Borali estão bloqueadas.")).toBeVisible();
  expect(await push.asked()).toBe(1);
  expect(await push.stored()).toBeNull();
});

test.describe("on an iPhone, outside the installed app", () => {
  test.use({ userAgent: devices["iPhone 15"].userAgent });

  test("explains how to install instead of asking", async ({ page }) => {
    const push = await fakePush(page, "granted");
    const event = await createSavableEvent();
    await page.goto(`/natal/eventos/${event.id}`);
    await page.getByRole("button", { name: "Salvar Evento" }).click();
    await expect(page.getByText("Escolha “Adicionar à Tela de Início”.")).toBeVisible();
    expect(await push.asked()).toBe(0);
  });
});

test("a push shows the Reminder, and touching it opens the Event", async ({ page, context }) => {
  await page.goto("/natal");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const [worker] = context.serviceWorkers();

  const result = await worker.evaluate(async () => {
    const scope = self as unknown as ServiceWorkerGlobalScope;
    const settle = async (event: ExtendableEvent) => {
      const pending: Promise<unknown>[] = [];
      event.waitUntil = (work) => void pending.push(work);
      scope.dispatchEvent(event);
      await Promise.all(pending);
    };
    // Chromium for tests shows no notifications, and browsers only open a window after a real touch.
    const shown: { title: string; options?: NotificationOptions }[] = [];
    const opened: string[] = [];
    scope.registration.showNotification = async (title, options) => void shown.push({ title, options });
    scope.clients.openWindow = async (url) => {
      opened.push(String(url));
      return null;
    };
    const push = (data: string) => settle(new PushEvent("push", { data }));
    const touchLast = () => {
      const notification = { close() {}, data: shown.at(-1)!.options!.data };
      return settle(Object.assign(new ExtendableEvent("notificationclick"), { notification }));
    };

    const message = { title: "Sarau", body: "Hoje, às 19:30", path: "/natal/eventos/1", tag: "event-1" };
    await push(JSON.stringify(message));
    await touchLast();
    await push(JSON.stringify({ ...message, path: "https://evil.test/" }));
    await touchLast();
    await push("not json");
    return { shown, opened, origin: scope.location.origin };
  });

  expect(result.shown[0]).toMatchObject({ title: "Sarau", options: { body: "Hoje, às 19:30", tag: "event-1" } });
  expect(result.shown[2].title).toBe("Borali");
  expect(result.opened).toEqual([`${result.origin}/natal/eventos/1`, result.origin]);
});
