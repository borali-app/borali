/** What the widget says it is for. Cloudflare returns it with the answer. */
export const SIGN_IN_ACTION = "sign-in";
export const PAGE_REQUEST_ACTION = "page-request";

/** Cloudflare's public test keys: their answers have a made-up hostname and no action. */
const TEST_SECRET = /^[123]x0+AA$/;
const MAX_TOKEN_LENGTH = 2048;

type Expected = { action: string; hostname: string };
type Turnstile = { siteKey: string; verify(token: string | undefined, expected: Expected): Promise<boolean> };

/** Cloudflare Turnstile. null when neither key is set; with only one, throws instead of leaving the check out. */
export function turnstile(
  siteKey = process.env.TURNSTILE_SITE_KEY,
  secret = process.env.TURNSTILE_SECRET_KEY,
): Turnstile | null {
  if (!siteKey && !secret) return null;
  if (!siteKey || !secret) throw new Error("TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must be set together");
  return {
    siteKey,
    /** The token must come from this action, on this site. Any failure counts as not verified. */
    async verify(token, { action, hostname }) {
      if (!token || token.length > MAX_TOKEN_LENGTH) return false;
      try {
        const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ secret, response: token }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`Turnstile responded ${response.status}`);
        const result = (await response.json()) as { success?: boolean; action?: string; hostname?: string };
        if (result.success !== true) return false;
        return TEST_SECRET.test(secret) || (result.action === action && result.hostname === hostname);
      } catch (error) {
        console.error("Turnstile did not answer", error);
        return false;
      }
    },
  };
}
