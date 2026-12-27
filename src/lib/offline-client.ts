import { AGENDA_COPIES, copiedAt, COPY_HEADER, SAVED_COPIES } from "./offline-copy";

const HOUR = 60 * 60 * 1000;
/** Each copy is a request a day: the Events coming sooner are enough. */
const MAX_SAVED_COPIES = 50;
const OUTDATED_KEY = "borali:copies-outdated";

const isSupported = () => "caches" in window && "serviceWorker" in navigator;

export async function isServerReachable(): Promise<boolean> {
  try {
    // The service worker does not answer HEAD from its copies.
    return (await fetch("/manifest.webmanifest", { method: "HEAD", cache: "no-store" })).ok;
  } catch {
    return false;
  }
}

async function store(cacheName: string, path: string): Promise<void> {
  const response = await fetch(path, { headers: { [COPY_HEADER]: "1" } });
  const cache = await caches.open(cacheName);
  if (response.ok && !response.redirected) await cache.put(path, response);
  // Taken down: the copy would announce what no longer exists.
  else if (response.status === 404) await cache.delete(path);
}

async function storeOlderThan(age: number, cacheName: string, path: string): Promise<void> {
  const copy = await (await caches.open(cacheName)).match(path);
  if (!copy || Date.now() - copiedAt(copy).getTime() > age) await store(cacheName, path);
}

/** Keeps the agenda being seen: the service worker does not see every way of getting to it. */
export async function keepAgenda(city: string): Promise<void> {
  if (isSupported() && navigator.onLine) await storeOlderThan(HOUR, AGENDA_COPIES, `/${city}`);
}

const eventPath = (city: string, id: number) => `/${city}/eventos/${id}`;

export async function keepSavedEvent(city: string, id: number): Promise<void> {
  if (!isSupported()) return;
  await store(SAVED_COPIES, eventPath(city, id));
  await storeOlderThan(24 * HOUR, SAVED_COPIES, `/${city}/salvos`);
}

export async function dropSavedEvent(city: string, id: number): Promise<void> {
  if (isSupported()) await (await caches.open(SAVED_COPIES)).delete(eventPath(city, id));
}

/** Leaves copies of these Events only, in the order given, and of the list in this City. */
export async function keepOnlySavedEvents(city: string, events: { id: number; city: string }[]): Promise<void> {
  if (!isSupported()) return;
  const paths = [`/${city}/salvos`, ...events.slice(0, MAX_SAVED_COPIES).map((event) => eventPath(event.city, event.id))];
  const cache = await caches.open(SAVED_COPIES);
  for (const { url } of await cache.keys()) {
    if (!paths.includes(new URL(url).pathname)) await cache.delete(url);
  }
  for (const path of paths) await storeOlderThan(24 * HOUR, SAVED_COPIES, path);
}

/** Renews once a day what is kept. After a new version of the app, everything: the old styles and scripts are gone. */
export async function renewCopies(): Promise<void> {
  if (!isSupported() || !navigator.onLine) return;
  const isOutdated = localStorage.getItem(OUTDATED_KEY) !== null;
  for (const cacheName of isOutdated ? [AGENDA_COPIES, SAVED_COPIES] : [SAVED_COPIES]) {
    const cache = await caches.open(cacheName);
    for (const { url } of await cache.keys()) {
      const { pathname, search } = new URL(url);
      if (search) await cache.delete(url);
      else await storeOlderThan(isOutdated ? 0 : 24 * HOUR, cacheName, pathname);
    }
  }
  localStorage.removeItem(OUTDATED_KEY);
}

/** Until it is all renewed, the next visit tries again. */
export async function renewCopiesAfterUpdate(): Promise<void> {
  localStorage.setItem(OUTDATED_KEY, "1");
  await renewCopies();
}
