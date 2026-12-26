const offset = (instant: number, timeZone: string): number => {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(instant)
    .find((part) => part.type === "timeZoneName")!.value;
  const [, sign, hours, minutes] = /GMT([+-])?(\d{2})?:?(\d{2})?/.exec(name)!;
  const total = Number(hours ?? 0) * 60 + Number(minutes ?? 0);
  return (sign === "-" ? -total : total) * 60_000;
};

/** Converts a wall-clock time ("2026-12-05T20:00") in the City's time zone to an instant. */
export function instantInZone(wallTime: string, timeZone: string): Date {
  const asUtc = Date.parse(`${wallTime}Z`);
  if (Number.isNaN(asUtc)) throw new RangeError(`Invalid time: ${wallTime}`);
  const first = asUtc - offset(asUtc, timeZone);
  return new Date(asUtc - offset(first, timeZone));
}

/** The inverse of instantInZone: the wall-clock time ("2026-12-05T20:00") of an instant in the City. */
export function wallTimeInZone(instant: Date, timeZone: string): string {
  return instant
    .toLocaleString("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" })
    .replace(" ", "T");
}
