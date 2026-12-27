import type { SavedEventDetails } from "@/use-cases/saved-events";

const KEY = "borali:saved-details";

/** The saved Events as last seen, to list them offline. */
export function writeSavedDetails(events: SavedEventDetails[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(events));
  } catch {
    // Without space, the list only works online.
  }
}

/** null when there is nothing readable. */
export function readSavedDetails(): SavedEventDetails[] | null {
  try {
    return parseSavedDetails(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function parseSavedDetails(text: string | null): SavedEventDetails[] | null {
  try {
    const events = JSON.parse(text ?? "null") as (Omit<SavedEventDetails, "session"> & { session: string | null })[] | null;
    if (!Array.isArray(events)) return null;
    return events.map((event) => {
      const session = event.session === null ? null : new Date(event.session);
      const isValid =
        Number.isSafeInteger(event.id) &&
        typeof event.title === "string" &&
        typeof event.city.slug === "string" &&
        typeof event.city.timeZone === "string" &&
        !Number.isNaN(session?.getTime());
      if (!isValid) throw new TypeError("Unreadable saved Event");
      return { ...event, session };
    });
  } catch {
    return null;
  }
}
