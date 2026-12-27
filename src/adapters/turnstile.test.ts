import { afterEach, expect, it, vi } from "vitest";
import { turnstile } from "./turnstile";

afterEach(() => vi.unstubAllGlobals());

const answer = (response: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(response));

it("is off only when neither key is set", () => {
  expect(turnstile("", "")).toBeNull();
  expect(() => turnstile("site", "")).toThrow();
  expect(() => turnstile("", "secret")).toThrow();
});

const expected = { action: "sign-in", hostname: "borali.test" };

it("accepts only what Cloudflare confirms for this action and site", async () => {
  const { verify } = turnstile("site", "secret")!;
  answer(async () => Response.json({ success: true, ...expected }));
  expect(await verify("token", expected)).toBe(true);
  expect(await verify(undefined, expected)).toBe(false);
  expect(await verify("x".repeat(2049), expected)).toBe(false);
  expect(fetch).toHaveBeenCalledOnce();

  for (const other of [{ success: false }, { action: "comment" }, { hostname: "elsewhere.test" }, { hostname: undefined }]) {
    answer(async () => Response.json({ success: true, ...expected, ...other }));
    expect(await verify("token", expected), JSON.stringify(other)).toBe(false);
  }
});

it("denies when Cloudflare does not answer", async () => {
  const { verify } = turnstile("site", "secret")!;
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  answer(async () => Response.json({ success: true, ...expected }, { status: 502 }));
  expect(await verify("token", expected)).toBe(false);
  answer(() => Promise.reject(new Error("offline")));
  expect(await verify("token", expected)).toBe(false);
  log.mockRestore();
});

it("does not compare the made-up answers of the test keys", async () => {
  const { verify } = turnstile("site", "1x0000000000000000000000000000000AA")!;
  answer(async () => Response.json({ success: true, hostname: "example.com" }));
  expect(await verify("token", expected)).toBe(true);
});
