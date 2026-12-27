import { sendNotification, WebPushError } from "web-push";
import { vapidKeys } from "@/lib/vapid";
import type { PushSender } from "@/use-cases/push-delivery";

/** What the push services see as the sender's contact. */
const SUBJECT = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "borali-pied.vercel.app"}`;
const TIMEOUT = 10_000;

/** null without the VAPID keys. */
export function webPushSender(keys = vapidKeys()): PushSender | null {
  if (!keys) return null;
  return {
    async send({ endpoint, p256dh, auth }, message, { ttlSeconds }) {
      try {
        await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
          vapidDetails: { subject: SUBJECT, ...keys },
          TTL: ttlSeconds,
          timeout: TIMEOUT,
        });
        return "sent";
      } catch (error) {
        if (!(error instanceof WebPushError)) throw error;
        if (error.statusCode === 404 || error.statusCode === 410) return "expired";
        // The library's error carries the endpoint; this one does not.
        throw new Error(`The push service responded ${error.statusCode}`);
      }
    },
  };
}
