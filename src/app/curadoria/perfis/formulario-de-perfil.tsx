"use client";

import { useActionState } from "react";
import { cadastrar, type EstadoDoCadastro } from "./acoes";

export function FormularioDePerfil({ cidade }: { cidade: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoDoCadastro, FormData>(cadastrar, {});
  return (
    <form action={enviar} className="formulario">
      <input type="hidden" name="cidade" value={cidade} />
      <label>
        Perfil (@)
        <input name="usuario" required placeholder="@perfil" />
      </label>
      <label>
        Resposta do perfil
        <select name="estado" defaultValue="autorizado">
          <option value="autorizado">Autorizou a coleta</option>
          <option value="recusou">Recusou</option>
        </select>
      </label>
      <button type="submit" disabled={enviando}>
        Cadastrar
      </button>
      {estado.erro && <p role="alert">{estado.erro}</p>}
      {estado.cadastrado && <p role="status">@{estado.cadastrado} foi cadastrado.</p>}
    </form>
  );
}
