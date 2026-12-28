/** An attraction of the Event; the order in the list is the order of appearance. */
export type LineupItem = { time: string | null; name: string };

/** Reads one attraction per line, with an optional time first: "20:00 Dona Joana", "20h30 - Dona Joana". */
export function parseLineup(text: string): LineupItem[] | null {
  // Browsers submit line breaks as CRLF.
  const items = text.split(/\r?\n/).flatMap((line): LineupItem[] => {
    const [, hours, colon, h, rest] = /^\s*(\d{1,2})(?::(\d{2})|h(\d{2})?)(?:\s*[-–—:]\s*|\s+)(.+)$/i.exec(line) ?? [];
    const time = hours ? validTime(hours, colon ?? h ?? "00") : null;
    const name = (time ? rest : line).trim();
    return name ? [{ time, name }] : [];
  });
  return items.length > 0 ? items : null;
}

export function formatLineup(lineup: LineupItem[] | null | undefined): string {
  return (lineup ?? []).map(({ time, name }) => (time ? `${time} ${name}` : name)).join("\n");
}

/** Drops empty names and unreadable times, as they may come from the extractor: "20:00", "20h" and "20h30" are read. */
export function normalizeLineup(lineup: LineupItem[] | null): LineupItem[] | null {
  const items = (lineup ?? []).flatMap(({ time, name }): LineupItem[] => {
    const [, hours, minutes, minutesAfterH] = /^(\d{1,2})(?::(\d{2})(?::\d{2})?|\s*h\s*(\d{2})?(?:min)?)$/i.exec(time?.trim() ?? "") ?? [];
    return name.trim() ? [{ time: hours ? validTime(hours, minutes ?? minutesAfterH ?? "00") : null, name: name.trim() }] : [];
  });
  return items.length > 0 ? items : null;
}

const validTime = (hours: string, minutes: string): string | null =>
  Number(hours) < 24 && Number(minutes) < 60 ? `${hours.padStart(2, "0")}:${minutes}` : null;
