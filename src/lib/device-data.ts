/**
 * What the public keeps on the device, without an account (ADR 0003). The ids and dates are the server's and the
 * version is written along, so that an account can import it later.
 */
export type DeviceData = {
  version: 1;
  savedEvents: { id: number; savedAt: string }[];
  followedCategories: { id: number; followedAt: string }[];
};

export const SAVED_EVENTS_LIMIT = 300;
const KEY = "borali:device";
const EMPTY: DeviceData = { version: 1, savedEvents: [], followedCategories: [] };

/** Anything unreadable, such as data edited by hand, counts as nothing saved. */
export function parseDeviceData(text: string | null): DeviceData {
  try {
    const data = JSON.parse(text ?? "null") as Partial<DeviceData> | null;
    if (data?.version !== 1) return EMPTY;
    const valid = <T extends { id: number }>(list: T[] | undefined) =>
      Array.isArray(list) ? list.filter((item) => Number.isSafeInteger(item?.id)) : [];
    return { version: 1, savedEvents: valid(data.savedEvents), followedCategories: valid(data.followedCategories) };
  } catch {
    return EMPTY;
  }
}

/** Saves the Event, or removes it if it was saved. Above the limit, the oldest one gives way. */
export function toggleSavedEvent(data: DeviceData, id: number, now: Date): DeviceData {
  const others = data.savedEvents.filter((event) => event.id !== id);
  if (others.length < data.savedEvents.length) return { ...data, savedEvents: others };
  return { ...data, savedEvents: [...others, { id, savedAt: now.toISOString() }].slice(-SAVED_EVENTS_LIMIT) };
}

export function toggleFollowedCategory(data: DeviceData, id: number, now: Date): DeviceData {
  const others = data.followedCategories.filter((category) => category.id !== id);
  if (others.length < data.followedCategories.length) return { ...data, followedCategories: others };
  return { ...data, followedCategories: [...others, { id, followedAt: now.toISOString() }] };
}

const listeners = new Set<() => void>();
let cached: { text: string | null; data: DeviceData } = { text: null, data: EMPTY };

/** The same object while nothing changes, as useSyncExternalStore requires. */
export function readDeviceData(): DeviceData {
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    // Storage blocked by the browser.
  }
  if (text !== cached.text) cached = { text, data: parseDeviceData(text) };
  return cached.data;
}

export const emptyDeviceData = () => EMPTY;

/** Throws when the browser does not let the site store anything. */
export function updateDeviceData(change: (data: DeviceData) => DeviceData): void {
  localStorage.setItem(KEY, JSON.stringify(change(readDeviceData())));
  for (const listener of listeners) listener();
}

export function subscribeToDeviceData(listener: () => void): () => void {
  listeners.add(listener);
  // Changes made in other tabs.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
