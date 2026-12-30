import { afterEach, expect, it, vi } from "vitest";
import { MailLimitReached, resend } from "./resend";

afterEach(() => vi.unstubAllGlobals());

const message = { to: "ana@exemplo.com", subject: "Oi", text: "<b>Texto</b>" };

it("is off without a key", () => expect(resend("")).toBeNull());

it("sends plain text from the site's own address", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "1" })));
  await resend("key")!.send(message);
  const [url, init] = vi.mocked(fetch).mock.calls[0];
  expect(url).toBe("https://api.resend.com/emails");
  expect(JSON.parse(String(init!.body))).toEqual({
    from: "Borali <contato@eiborali.com.br>",
    to: ["ana@exemplo.com"],
    subject: "Oi",
    text: "<b>Texto</b>",
  });
});

it("tells when it was not sent", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 403 })));
  await expect(resend("key")!.send(message)).rejects.toThrow("403");
});

it("lets the mail app turn the emails off, and does not repeat one", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "1" })));
  await resend("key")!.send({ ...message, idempotencyKey: "a/1", unsubscribeUrl: "https://borali.test/desligar" });
  const init = vi.mocked(fetch).mock.calls[0][1]!;
  expect(init.headers).toMatchObject({ "Idempotency-Key": "a/1" });
  expect(JSON.parse(String(init.body)).headers).toEqual({
    "List-Unsubscribe": "<https://borali.test/desligar>",
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });
});

it("tells apart the limit, which stops the next ones too", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 429 })));
  await expect(resend("key")!.send(message)).rejects.toThrow(MailLimitReached);
});
