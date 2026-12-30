import type { PushMessage } from "@/use-cases/push-delivery";
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist, type SerwistPlugin } from "serwist";
import { AGENDA_COPIES, copiedAt, COPY_HEADER, SAVED_COPIES, stampCopy } from "@/lib/offline-copy";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const WEEK_SECONDS = 7 * 24 * 60 * 60;
/** With a copy at hand, nobody waits longer than this on a bad connection. */
const PAGE_TIMEOUT_SECONDS = 6;

const isPage = (request: Request, sameOrigin: boolean) => sameOrigin && request.mode === "navigate";
const isAgenda = (url: URL) => /^\/(?!(?:privacidade|termos)\/?$)[^/~]+\/?$/.test(url.pathname);

/** Looks also among the saved pages and, for an agenda with filters, for the one without; tells how old it is. */
const offlineCopy: SerwistPlugin = {
  async cachedResponseWillBeUsed({ request, cachedResponse }) {
    const url = new URL(request.url);
    const saved = await caches.match(url.pathname, { cacheName: SAVED_COPIES });
    let copy = cachedResponse;
    if (saved && (!copy || copiedAt(saved) > copiedAt(copy))) copy = saved;
    if (!copy && isAgenda(url)) {
      const agenda = await caches.match(url.pathname, { cacheName: AGENDA_COPIES });
      if (agenda && Date.now() - copiedAt(agenda).getTime() < WEEK_SECONDS * 1000) copy = agenda;
    }
    return copy && stampCopy(copy);
  },
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      // Screens of signed-in members are not cached: they would outlive "Sair". Nor is the one opened from an email.
      matcher: ({ url, sameOrigin }) => sameOrigin && /^\/(curadoria|produtor|entrar|auth|lembretes)(\/|$)/.test(url.pathname),
      handler: new NetworkOnly(),
    },
    {
      // Each Turnstile challenge is good only once.
      matcher: ({ url }) => url.hostname === "challenges.cloudflare.com",
      handler: new NetworkOnly(),
    },
    {
      // A page to be kept: an old copy would not do.
      matcher: ({ request, sameOrigin }) => sameOrigin && request.headers.has(COPY_HEADER),
      handler: new NetworkOnly(),
    },
    {
      matcher: ({ request, url, sameOrigin }) => isPage(request, sameOrigin) && isAgenda(url),
      handler: new NetworkFirst({
        cacheName: AGENDA_COPIES,
        networkTimeoutSeconds: PAGE_TIMEOUT_SECONDS,
        plugins: [new ExpirationPlugin({ maxEntries: 12, maxAgeSeconds: WEEK_SECONDS }), offlineCopy],
      }),
    },
    {
      matcher: ({ request, sameOrigin }) => isPage(request, sameOrigin),
      handler: new NetworkFirst({
        cacheName: "visited-pages",
        networkTimeoutSeconds: PAGE_TIMEOUT_SECONDS,
        plugins: [new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: WEEK_SECONDS }), offlineCopy],
      }),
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
