"use client";

import { useActionState, useState } from "react";
import { signInWithGoogle, signInByEmail, type SignInState } from "./actions";
import { TurnstileWidget } from "./turnstile-widget";

/** Without a site key, there is no captcha. */
export function SignInForm({ siteKey, action }: { siteKey?: string; action: string }) {
  const [token, setToken] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [state, submit, submitting] = useActionState<SignInState, FormData>(async (previous, form) => {
    const result = await signInByEmail(previous, form);
    // The token is spent, whatever the answer.
    setToken("");
    setAttempt((current) => current + 1);
    return result;
  }, {});

  if (state.sentTo) {
    return (
      <p role="status">
        Enviamos um link de acesso para <strong>{state.sentTo}</strong>. Abra seu e-mail neste aparelho.
      </p>
    );
  }

  const waiting = siteKey !== undefined && !token;
  return (
    <>
      {siteKey && <TurnstileWidget key={attempt} siteKey={siteKey} action={action} onToken={setToken} />}
      <form action={signInWithGoogle}>
        <input type="hidden" name="captcha" value={token} />
        <button type="submit" disabled={waiting}>
          Entrar com Google
        </button>
      </form>
      <p>ou receba um link por e-mail:</p>
      <form action={submit} className="form">
        <input type="hidden" name="captcha" value={token} />
        <label>
          E-mail
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <button type="submit" disabled={submitting || waiting}>
          {submitting ? "Enviando…" : "Receber link de acesso"}
        </button>
        {state.error && <p role="alert">{state.error}</p>}
      </form>
    </>
  );
}
