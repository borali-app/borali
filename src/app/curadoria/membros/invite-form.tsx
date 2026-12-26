"use client";

import { useActionState } from "react";
import { invite, type InviteState } from "./actions";

export function InviteForm({ cities }: { cities: { slug: string; name: string }[] }) {
  const [state, submit, submitting] = useActionState<InviteState, FormData>(invite, {});
  return (
    <form action={submit} className="form">
      <label>
        E-mail
        <input name="email" type="email" required />
      </label>
      <label>
        Papel
        <select name="role" defaultValue="curator">
          <option value="curator">Curador</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      <fieldset>
        <legend>Cidades (para Curador)</legend>
        {cities.map((city) => (
          <label key={city.slug} className="option">
            <input type="checkbox" name="city" value={city.slug} /> {city.name}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={submitting}>
        Convidar
      </button>
      {state.error && <p role="alert">{state.error}</p>}
      {state.invited && (
        <p role="status">{state.invited} foi convidado e já pode entrar com Google ou link por e-mail.</p>
      )}
    </form>
  );
}
