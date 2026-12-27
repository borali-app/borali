import type { PushMessage, PushSender } from "@/use-cases/push-delivery";

/** Records what it sends. `outcomes` says, by endpoint, what does not go well. */
export function fakePushSender(outcomes: Record<string, "expired" | "failure"> = {}) {
  const sent: { endpoint: string; message: PushMessage; ttlSeconds: number }[] = [];
  const sender: PushSender = {
    async send({ endpoint }, message, { ttlSeconds }) {
      if (outcomes[endpoint] === "expired") return "expired";
      if (outcomes[endpoint] === "failure") throw new Error("The push service responded 500");
      sent.push({ endpoint, message, ttlSeconds });
      return "sent";
    },
  };
  return { ...sender, sent };
}
