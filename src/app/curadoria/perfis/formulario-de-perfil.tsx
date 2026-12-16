"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { cadastrar, type EstadoDoCadastro } from "./acoes";

export function FormularioDePerfil({ cidade }: { cidade: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoDoCadastro, FormData>(cadastrar, {});
  const formulario = useRef<HTMLFormElement>(null);
  // Depois de cadastrar, o próximo perfil começa do zero, sem herdar o "Recusou" do anterior.
  useEffect(() => {
    if (estado.cadastrado) formulario.current?.reset();
  }, [estado]);
  return (
    <form
      ref={formulario}
      className="formulario"
      onSubmit={(evento) => {
        // Sem a prop action, o React não limpa os campos (nem volta para "Autorizou") quando há erro.
        evento.preventDefault();
        const dados = new FormData(evento.currentTarget);
        startTransition(() => enviar(dados));
      }}
    >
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
