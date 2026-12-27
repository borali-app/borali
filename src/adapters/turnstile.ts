type Turnstile = { siteKey: string; verify(token: string | undefined): Promise<boolean> };

/** Cloudflare Turnstile. null when neither key is set; with only one, throws instead of leaving the check out. */
export function turnstile(
  siteKey = process.env.TURNSTILE_SITE_KEY,
  secret = process.env.TURNSTILE_SECRET_KEY,
): Turnstile | null {
  if (!siteKey && !secret) return null;
  if (!siteKey || !secret) throw new Error("TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must be set together");
  return {
    siteKey,
    /** Any failure counts as not verified. */
    async verify(token) {
      if (!token) return false;
      try {
        const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ secret, response: token }),
          signal: AbortSignal.timeout(10_000),
        });
        const result = (await response.json()) as { success?: boolean };
        return result.success === true;
      } catch (error) {
        console.error("Turnstile did not answer", error);
        return false;
      }
    },
  };
}
