export type Email = {
  to: string;
  subject: string;
  text: string;
  /** The same key, within a day, does not send again. */
  idempotencyKey?: string;
  /** Where the mail app turns these emails off with a POST, without opening a page (RFC 8058). */
  unsubscribeUrl?: string;
};

export type Mailer = { send(email: Email): Promise<void> };

/** Too many at once, or the plan's limit for the day or month: the next ones would fail too. */
export class MailLimitReached extends Error {}

/** Its domain must be verified in Resend. */
const SENDER = "Borali <contato@eiborali.com.br>";

/** Plain text only: what people typed never turns into a link or markup. null without a key. */
export function resend(key = process.env.RESEND_API_KEY): Mailer | null {
  if (!key) return null;
  return {
    async send({ to, subject, text, idempotencyKey, unsubscribeUrl }) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
        },
        body: JSON.stringify({
          from: SENDER,
          to: [to],
          subject,
          text,
          ...(unsubscribeUrl && {
            headers: {
              "List-Unsubscribe": `<${unsubscribeUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          }),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 429) throw new MailLimitReached("Resend responded 429");
      // Without the body, which may repeat the address.
      if (!response.ok) throw new Error(`Resend responded ${response.status}`);
    },
  };
}
