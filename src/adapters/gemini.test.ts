import { afterEach, expect, it, vi } from "vitest";
import { geminiExtractor } from "./gemini";

afterEach(() => vi.unstubAllGlobals());

const input = { images: [], caption: "", today: "2026-12-27", timeZone: "America/Fortaleza", formats: [], categories: [] };
const extract = (response: Response, key = "key") => {
  vi.stubGlobal("fetch", async () => response);
  return geminiExtractor(key).extract(input);
};

it("returns the JSON of the answer", async () => {
  const answer = { candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"drafts"' }, { text: ":[]}" }] } }] };
  expect(await extract(Response.json(answer))).toEqual({ drafts: [] });
});

it.each([
  [402, "Your prepayment credits are depleted.", "no-credit"],
  [429, "Quota exceeded", "rate-limited"],
  [400, "API key not valid", "misconfigured"],
  [403, "Permission denied", "misconfigured"],
  [400, "Unable to process input image", "invalid"],
  [503, "Overloaded", "unavailable"],
])("tells why it failed: %i %s", async (status, message, reason) => {
  await expect(extract(new Response(message, { status }))).rejects.toMatchObject({ reason });
});

it("tells an answer cut off and a missing key", async () => {
  const cut = { candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"drafts":[{' }] } }] };
  await expect(extract(Response.json(cut))).rejects.toMatchObject({ reason: "too-long" });
  await expect(extract(Response.json({}), "")).rejects.toMatchObject({ reason: "misconfigured" });
});
