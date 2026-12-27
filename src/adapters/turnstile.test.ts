import { afterEach, expect, it, vi } from "vitest";
import { turnstile } from "./turnstile";

afterEach(() => vi.unstubAllGlobals());

const answer = (response: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(response));

it("is off only when neither key is set", () => {
  expect(turnstile("", "")).toBeNull();
  expect(() => turnstile("site", "")).toThrow();
  expect(() => turnstile("", "secret")).toThrow();
});

it("accepts only what Cloudflare confirms", async () => {
  const { verify } = turnstile("site", "secret")!;
  answer(async () => Response.json({ success: true }));
  expect(await verify("token")).toBe(true);
  expect(await verify(undefined)).toBe(false);
  expect(fetch).toHaveBeenCalledOnce();

  answer(async () => Response.json({ success: false }));
  expect(await verify("token")).toBe(false);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  answer(async () => new Response("<html>", { status: 502 }));
  expect(await verify("token")).toBe(false);
  answer(() => Promise.reject(new Error("offline")));
  expect(await verify("token")).toBe(false);
  log.mockRestore();
});
