import type { Clock } from "@/lib/clock";

export function fakeClock(instant: string): Clock {
  return { now: () => new Date(instant) };
}
