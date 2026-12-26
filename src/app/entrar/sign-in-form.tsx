"use client";

import { useActionState } from "react";
import { signInWithGoogle, signInByEmail, type SignInState } from "./actions";

export function SignInForm() {
  const [state, submit, submitting] = useActionState<SignInState, FormData>(signInByEmail, {});

  if (state.sentTo) {
    return (
      <p role="status">
        Enviamos um link de acesso para <strong>{state.sentTo}</strong>. Abra seu e-mail neste aparelho.
      </p>
    );
  }

  return (
    <>
      <form action={signInWithGoogle}>
        <button type="submit">Entrar com Google</button>
      </form>
      <p>ou receba um link por e-mail:</p>
      <form action={submit} className="form">
        <label>
          E-mail
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <button type="submit" disabled={submitting}>
          {submitting ? "Enviando…" : "Receber link de acesso"}
        </button>
        {state.error && <p role="alert">{state.error}</p>}
      </form>
    </>
  );
}
