"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { TurnstileWidget } from "@/app/entrar/turnstile-widget";
import { sendPageRequest, type PageRequestState } from "./actions";

/** Without a site key, there is no captcha. */
export function RequestForm({
  city,
  producer,
  siteKey,
  action,
}: {
  city: string;
  producer: { id: number; name: string } | null;
  siteKey?: string;
  action: string;
}) {
  const [token, setToken] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [state, submit, submitting] = useActionState<PageRequestState, FormData>(async (previous, form) => {
    const result = await sendPageRequest(city, producer?.id ?? null, previous, form);
    // The token is spent, whatever the answer.
    setToken("");
    setAttempt((current) => current + 1);
    return result;
  }, {});

  if (state.sent) {
    return (
      <p role="status">
        Recebemos o seu pedido. Se ele for aprovado, você recebe a resposta por e-mail e entra com esse mesmo endereço.
      </p>
    );
  }

  return (
    <form
      className="form"
      onSubmit={(event) => {
        // Without the action prop, React does not clear the fields when the server returns an error.
        event.preventDefault();
        const input = new FormData(event.currentTarget);
        startTransition(() => submit(input));
      }}
    >
      {!producer && (
        <label>
          Nome do Produtor cultural
          <input name="producer" required maxLength={120} placeholder="Grupo, coletivo, espaço ou pessoa" />
        </label>
      )}
      <label>
        Seu nome
        <input name="name" autoComplete="name" required maxLength={120} />
      </label>
      <label>
        Seu e-mail
        <input name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label>
        Uma rede social do Produtor
        <input name="social" required maxLength={200} placeholder="@perfil ou https://…" />
      </label>
      <p>
        Usamos esses dados só para conferir o pedido e dar o acesso. Veja a{" "}
        <Link href="/privacidade">política de privacidade</Link>.
      </p>
      {siteKey && <TurnstileWidget key={attempt} siteKey={siteKey} action={action} onToken={setToken} />}
      <input type="hidden" name="captcha" value={token} />
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={submitting || (siteKey !== undefined && !token)}>
        {submitting ? "Enviando…" : "Enviar pedido"}
      </button>
    </form>
  );
}
