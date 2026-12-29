"use client";

import { useActionState, useState, useTransition } from "react";
import { inviteAccount, removeAccount, type AccountState } from "../actions";

export function Accounts({ producerId, emails }: { producerId: number; emails: string[] }) {
  const [state, submit, submitting] = useActionState<AccountState, FormData>(inviteAccount.bind(null, producerId), {});
  const [removeError, setRemoveError] = useState<string>();
  const [removing, startRemoving] = useTransition();
  const remove = (email: string) => {
    if (!confirm(`Remover o acesso de ${email} a esta página? Vale na hora.`)) return;
    startRemoving(async () => setRemoveError((await removeAccount(producerId, email)).error));
  };
  return (
    <section aria-labelledby="accounts">
      <h2 id="accounts">Quem cuida desta página</h2>
      <p>
        Quem você convidar entra com este e-mail e edita nome, produtora e redes desta página, sem acesso à Curadoria.
        Confirme antes que a pessoa é mesmo do Produtor.
      </p>
      {emails.length > 0 && (
        <ul>
          {emails.map((email) => (
            <li key={email}>
              {email}{" "}
              <button
                type="button"
                onClick={() => remove(email)}
                disabled={removing}
                aria-label={`Remover o acesso de ${email}`}
              >
                Remover acesso
              </button>
            </li>
          ))}
        </ul>
      )}
      {removeError && <p role="alert">{removeError}</p>}
      <form action={submit} className="form">
        <label>
          E-mail
          <input name="email" type="email" required />
        </label>
        <button type="submit" disabled={submitting}>
          Convidar
        </button>
        {state.error && <p role="alert">{state.error}</p>}
        {state.invited && (
          <p role="status">
            {state.invited} já pode entrar em /entrar. O Borali não envia o convite: avise a pessoa.
          </p>
        )}
      </form>
    </section>
  );
}
