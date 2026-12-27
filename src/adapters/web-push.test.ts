import { createECDH, randomBytes } from "node:crypto";
import { expect, it, vi } from "vitest";
import { generateRequestDetails, generateVAPIDKeys, sendNotification, WebPushError } from "web-push";
import { webPushSender } from "./web-push";

// Everything real but the request itself.
vi.mock("web-push", { spy: true });

const device = createECDH("prime256v1");
const target = {
  endpoint: "https://fcm.googleapis.com/fcm/send/secret-endpoint",
  p256dh: device.generateKeys().toString("base64url"),
  auth: randomBytes(16).toString("base64url"),
};
const message = { title: "Show", body: "Hoje, às 20:00", path: "/natal/eventos/1", tag: "event-1" };
const respond = (statusCode: number) =>
  vi
    .mocked(sendNotification)
    .mockRejectedValue(new WebPushError("Received unexpected response code", statusCode, {}, "", target.endpoint));

it("is off without the VAPID keys", () => {
  expect(webPushSender(null)).toBeNull();
});

it("builds a request the push services accept, encrypted and signed", async () => {
  const send = vi.mocked(sendNotification).mockResolvedValue({ statusCode: 201, body: "", headers: {} });
  await expect(webPushSender(generateVAPIDKeys())!.send(target, message, { ttlSeconds: 90 })).resolves.toBe("sent");

  const request = generateRequestDetails(...(send.mock.lastCall as Parameters<typeof generateRequestDetails>));
  expect(request.headers).toMatchObject({ TTL: 90, "Content-Encoding": "aes128gcm" });
  expect(request.headers.Authorization).toMatch(/^vapid t=/);
  expect(request.body.toString()).not.toContain("Show");
});

it("tells an expired subscription from a failure, without revealing the endpoint", async () => {
  const sender = webPushSender(generateVAPIDKeys())!;
  for (const status of [404, 410]) {
    respond(status);
    await expect(sender.send(target, message, { ttlSeconds: 90 })).resolves.toBe("expired");
  }
  // 403 is a problem with our key, not with the device.
  for (const status of [403, 429, 500]) {
    respond(status);
    const error: Error = await sender.send(target, message, { ttlSeconds: 90 }).then(() => null, (error) => error);
    expect(error.message).toBe(`The push service responded ${status}`);
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain("secret-endpoint");
  }
});
