import { removePush, syncPush } from "@/app/[city]/salvos/actions";
import { readDeviceData } from "./device-data";

export type PushState = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

const LAST_SYNC_KEY = "borali:push-synced-at";
const DAY = 24 * 60 * 60 * 1000;

const listeners = new Set<() => void>();
let state: PushState = "loading";

export const readPushState = () => state;
export const loadingPushState = (): PushState => "loading";

export function subscribeToPushState(listener: () => void): () => void {
  listeners.add(listener);
  void refreshPushState();
  return () => listeners.delete(listener);
}

async function refreshPushState(): Promise<PushState> {
  const next = await detect();
  if (next !== state) {
    state = next;
    for (const listener of listeners) listener();
  }
  return next;
}

async function detect(): Promise<PushState> {
  // On iOS only the installed app receives push.
  if (isIos() && !matchMedia("(display-mode: standalone)").matches) return "ios-install";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" && (await currentSubscription()) ? "on" : "off";
}

/** iPadOS says it is a Mac, but Macs have no touch screen. */
const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker?.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

/** Whether saving or following for the first time is the moment to ask. Never asks again whoever has answered. */
export const canAskPermission = () => state === "off" && Notification.permission === "default";

/** Call it straight from a click: browsers ignore a permission request made on its own. Throws if it cannot turn on. */
export async function enablePush({ city, vapidKey }: { city: string; vapidKey: string }): Promise<void> {
  if ((await Notification.requestPermission()) === "granted") {
    const registration = await withTimeout(navigator.serviceWorker.ready);
    // One made with another key would be refused, both here and when sending.
    await (await registration.pushManager.getSubscription())?.unsubscribe();
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: vapidKey,
    });
    try {
      await syncDevice(city);
    } catch (error) {
      // Do not look on while the server does not know about it.
      await subscription.unsubscribe();
      await refreshPushState();
      throw error;
    }
  }
  await refreshPushState();
}

export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription();
  if (subscription) {
    try {
      await removePush(subscription.endpoint);
    } finally {
      // Even without the server, nothing else arrives here.
      await subscription.unsubscribe();
    }
  }
  await refreshPushState();
}

let queue: Promise<void> = Promise.resolve();

/** Tells the server what is saved and followed, if notifications are on. In order, so that the last change wins. */
export function syncDevice(city: string): Promise<void> {
  const sync = queue.then(async () => {
    const subscription = await currentSubscription();
    if (!subscription) return;
    // Until it works, the next visit tries again.
    localStorage.removeItem(LAST_SYNC_KEY);
    const { keys } = subscription.toJSON();
    const { savedEvents, followedCategories } = readDeviceData();
    const { error } = await syncPush({
      endpoint: subscription.endpoint,
      p256dh: keys?.p256dh ?? "",
      auth: keys?.auth ?? "",
      city,
      savedEvents: savedEvents.map(({ id }) => id),
      followedCategories: followedCategories.map(({ id }) => id),
    });
    if (error) throw new PushError(error);
    localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
  });
  queue = sync.catch(() => {});
  return sync;
}

/** Once a day, or when the last sync failed: also tells the server that the device is still in use. */
export async function syncDeviceDaily(city: string): Promise<void> {
  const last = Date.parse(localStorage.getItem(LAST_SYNC_KEY) ?? "");
  if (!(Date.now() - last < DAY)) await syncDevice(city);
}

/** With a message for the person. */
export class PushError extends Error {}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The service worker is not ready")), 10_000)),
  ]);
}
