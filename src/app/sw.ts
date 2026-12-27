import type { PushMessage } from "@/use-cases/push-delivery";
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      // Screens of signed-in members are not cached: they would outlive "Sair".
      matcher: ({ url, sameOrigin }) => sameOrigin && /^\/(curadoria|entrar|auth)(\/|$)/.test(url.pathname),
      handler: new NetworkOnly(),
    },
    {
      // Each Turnstile challenge is good only once.
      matcher: ({ url }) => url.hostname === "challenges.cloudflare.com",
      handler: new NetworkOnly(),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [
      {
        url: "/~offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

serwist.addEventListeners();

self.addEventListener("push", (event) => {
  // Browsers require every push to show something, even one that cannot be read.
  let message: Partial<PushMessage> = {};
  try {
    message = event.data?.json() ?? {};
  } catch {}
  event.waitUntil(
    self.registration.showNotification(message.title ?? "Borali", {
      body: message.body,
      tag: message.tag,
      icon: "/icons/icon-192.png",
      lang: "pt-BR",
      data: { path: message.path },
      // Without it, a notification that replaces another one arrives in silence.
      renotify: !!message.tag,
    } as NotificationOptions),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.path ?? "/", self.location.origin);
  // Only pages of this site.
  const page = url.origin === self.location.origin ? url.href : self.location.origin;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((windows) => {
      const open = windows.find((client) => client.url === page);
      return open ? open.focus() : self.clients.openWindow(page);
    }),
  );
});
