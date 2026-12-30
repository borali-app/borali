export type Mailer = { send(message: { to: string; subject: string; text: string }): Promise<void> };

/** Its domain must be verified in Resend. */
const SENDER = "Borali <contato@eiborali.com.br>";

/** Plain text only: what people typed never turns into a link or markup. null without a key. */
export function resend(key = process.env.RESEND_API_KEY): Mailer | null {
  if (!key) return null;
  return {
    async send({ to, subject, text }) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: SENDER, to: [to], subject, text }),
        signal: AbortSignal.timeout(10_000),
      });
      // Without the body, which may repeat the address.
      if (!response.ok) throw new Error(`Resend responded ${response.status}`);
    },
  };
}
