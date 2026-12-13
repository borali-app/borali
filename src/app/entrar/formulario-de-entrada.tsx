"use client";

import { useActionState } from "react";
import { entrarComGoogle, entrarPorEmail, type EstadoDaEntrada } from "./acoes";

export function FormularioDeEntrada() {
  const [estado, enviar, enviando] = useActionState<EstadoDaEntrada, FormData>(entrarPorEmail, {});

  if (estado.enviadoPara) {
    return (
      <p role="status">
        Enviamos um link de acesso para <strong>{estado.enviadoPara}</strong>. Abra seu e-mail neste aparelho.
      </p>
    );
  }

  return (
    <>
      <form action={entrarComGoogle}>
        <button type="submit">Entrar com Google</button>
      </form>
      <p>ou receba um link por e-mail:</p>
      <form action={enviar} className="formulario">
        <label>
          E-mail
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <button type="submit" disabled={enviando}>
          {enviando ? "Enviando…" : "Receber link de acesso"}
        </button>
        {estado.erro && <p role="alert">{estado.erro}</p>}
      </form>
    </>
  );
}
