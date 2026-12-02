"use client";

import { useActionState } from "react";
import { convidar, type EstadoDoConvite } from "./acoes";

export function FormularioDeConvite({ cidades }: { cidades: { slug: string; nome: string }[] }) {
  const [estado, enviar, enviando] = useActionState<EstadoDoConvite, FormData>(convidar, {});
  return (
    <form action={enviar} className="formulario">
      <label>
        E-mail
        <input name="email" type="email" required />
      </label>
      <label>
        Papel
        <select name="papel" defaultValue="curador">
          <option value="curador">Curador</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      <fieldset>
        <legend>Cidades (para Curador)</legend>
        {cidades.map((cidade) => (
          <label key={cidade.slug} className="opcao">
            <input type="checkbox" name="cidade" value={cidade.slug} /> {cidade.nome}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={enviando}>
        Convidar
      </button>
      {estado.erro && <p role="alert">{estado.erro}</p>}
      {estado.convidado && (
        <p role="status">{estado.convidado} foi convidado e já pode entrar com Google ou link por e-mail.</p>
      )}
    </form>
  );
}
