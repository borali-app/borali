"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { register, type RegistrationState } from "./actions";

export function ProfileForm({ city }: { city: string }) {
  const [state, submit, submitting] = useActionState<RegistrationState, FormData>(register, {});
  const form = useRef<HTMLFormElement>(null);
  // After registering, the next profile starts from scratch, without inheriting the previous "Recusou".
  useEffect(() => {
    if (state.registered) form.current?.reset();
  }, [state]);
  return (
    <form
      ref={form}
      className="form"
      onSubmit={(event) => {
        // Without the action prop, React does not clear the fields (nor go back to "Autorizou") on error.
        event.preventDefault();
        const input = new FormData(event.currentTarget);
        startTransition(() => submit(input));
      }}
    >
      <input type="hidden" name="city" value={city} />
      <label>
        Perfil (@)
        <input name="username" required placeholder="@perfil" />
      </label>
      <label>
        Resposta do perfil
        <select name="state" defaultValue="authorized">
          <option value="authorized">Autorizou a coleta</option>
          <option value="declined">Recusou</option>
        </select>
      </label>
      <button type="submit" disabled={submitting}>
        Cadastrar
      </button>
      {state.error && <p role="alert">{state.error}</p>}
      {state.registered && <p role="status">@{state.registered} foi cadastrado.</p>}
    </form>
  );
}
