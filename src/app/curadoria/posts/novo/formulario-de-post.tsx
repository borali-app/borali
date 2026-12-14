"use client";

import { startTransition, useActionState } from "react";
import { LIMITE_DO_FLYER } from "@/casos-de-uso/imagens";
import type { CidadeCurada } from "@/casos-de-uso/membros";
import { colarPost, type EstadoDoPost } from "./acoes";

export function FormularioDePost({ cidades, cidadeInicial }: { cidades: CidadeCurada[]; cidadeInicial: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoDoPost, FormData>(colarPost, {});
  return (
    <form
      className="formulario"
      onSubmit={(evento) => {
        // Sem a prop action, o React não limpa os campos quando o servidor devolve um erro.
        evento.preventDefault();
        const dados = new FormData(evento.currentTarget);
        startTransition(() => enviar(dados));
      }}
    >
      {cidades.length > 1 ? (
        <label>
          Cidade
          <select name="cidade" defaultValue={cidadeInicial}>
            {cidades.map((cidade) => (
              <option key={cidade.slug} value={cidade.slug}>
                {cidade.nome}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="cidade" value={cidadeInicial} />
      )}
      <label>
        Link do post
        <input name="link" type="url" required placeholder="https://www.instagram.com/p/…" />
      </label>
      <label>
        Perfil que publicou (@)
        <input name="perfil" required placeholder="@perfil" />
      </label>
      <label>
        Flyer (JPG, PNG ou WebP, até 4 MB; opcional para perfil Business ou Creator)
        <input
          name="flyer"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(evento) => {
            // Acima do limite, a requisição nem chega ao servidor para devolver o erro.
            const flyer = evento.currentTarget.files?.[0];
            evento.currentTarget.setCustomValidity(
              flyer && flyer.size > LIMITE_DO_FLYER ? "O flyer pode ter até 4 MB." : "",
            );
          }}
        />
      </label>
      <label>
        Legenda do post
        <textarea name="legenda" rows={8} />
      </label>
      {estado.erro && <p role="alert">{estado.erro}</p>}
      <button type="submit" disabled={enviando}>
        {enviando ? "Extraindo Rascunhos…" : "Extrair Rascunhos"}
      </button>
    </form>
  );
}
