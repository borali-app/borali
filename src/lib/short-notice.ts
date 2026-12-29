import { instantInZone } from "./time-zone";

export const SHORT_NOTICE_DAYS = 5;

/** Whether the first Session, in the City's wall-clock time, may come before the Review. Those not filled in do not count. */
export function isShortNotice(starts: string[], now: Date, timeZone: string): boolean {
  const [first] = starts.filter((start) => !Number.isNaN(Date.parse(`${start}Z`))).sort();
  if (!first) return false;
  return instantInZone(first, timeZone).getTime() - now.getTime() < SHORT_NOTICE_DAYS * 24 * 60 * 60 * 1000;
}
