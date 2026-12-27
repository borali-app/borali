import { describe, expect, it } from "vitest";
import { stampCopy } from "./offline-copy";
import { parseSavedDetails } from "./saved-details";

describe("stampCopy", () => {
  it("writes in the page when it was copied, keeping its headers", async () => {
    const copy = new Response('<!DOCTYPE html><html lang="pt-BR"><body>Olá</body></html>', {
      headers: {
        date: "Sun, 27 Dec 2026 18:40:00 GMT",
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": "default-src 'self'",
        "content-encoding": "br",
      },
    });
    const stamped = await stampCopy(copy);

    expect(await stamped.text()).toBe(
      '<!DOCTYPE html><html data-copied-at="2026-12-27T18:40:00.000Z" lang="pt-BR"><body>Olá</body></html>',
    );
    expect(stamped.headers.get("content-security-policy")).toBe("default-src 'self'");
    expect(stamped.headers.has("content-encoding")).toBe(false);
  });
});

describe("parseSavedDetails", () => {
  it("reads what was written and ignores anything else", () => {
    const events = [
      { id: 1, title: "Show", status: "confirmed" as const, city: { slug: "natal", timeZone: "America/Fortaleza" }, session: new Date(0), hasNext: true },
    ];
    expect(parseSavedDetails(JSON.stringify(events))).toEqual(events);
    for (const text of [null, "{", "{}", '[{"id":1}]', "[null]"]) expect(parseSavedDetails(text)).toBeNull();
  });
});
