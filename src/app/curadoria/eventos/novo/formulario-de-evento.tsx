"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import type { LocalEncontrado, LocalSalvo } from "@/casos-de-uso/buscar-locais";
import type { LocalDoEvento } from "@/casos-de-uso/criar-evento";
import type { CidadeCurada } from "@/casos-de-uso/membros";
import { procurarLocais, publicarEvento, type EstadoDoEvento } from "./acoes";

type Props = {
  cidades: CidadeCurada[];
  cidadeInicial: string;
  formatos: string[];
  categorias: string[];
  regioesPorCidade: Record<string, string[]>;
};

export function FormularioDeEvento({ cidades, cidadeInicial, formatos, categorias, regioesPorCidade }: Props) {
  const [estado, publicar, publicando] = useActionState<EstadoDoEvento, FormData>(publicarEvento, {});
  const [cidade, setCidade] = useState(cidadeInicial);
  const [sessoes, setSessoes] = useState([0]);

  return (
    <form
      className="formulario"
      onSubmit={(evento) => {
        // Sem a prop action, o React não limpa os campos quando o servidor devolve um erro.
        evento.preventDefault();
        const dados = new FormData(evento.currentTarget);
        startTransition(() => publicar(dados));
      }}
    >
      {cidades.length > 1 ? (
        <label>
          Cidade
          <select name="cidade" value={cidade} onChange={(evento) => setCidade(evento.target.value)}>
            {cidades.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="cidade" value={cidade} />
      )}
      <label>
        Título
        <input name="titulo" required />
      </label>
      <label>
        Descrição
        <textarea name="descricao" rows={4} />
      </label>
      <label>
        Imagem (URL do flyer)
        <input name="imagem" type="url" />
      </label>
      <label>
        Formato
        <select name="formato" required defaultValue="">
          <option value="" disabled>
            Escolha
          </option>
          {formatos.map((formato) => (
            <option key={formato}>{formato}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>Categorias</legend>
        {categorias.map((categoria) => (
          <label key={categoria} className="opcao">
            <input type="checkbox" name="categoria" value={categoria} /> {categoria}
          </label>
        ))}
      </fieldset>

      <EscolhaDeLocal key={cidade} cidade={cidade} regioes={regioesPorCidade[cidade] ?? []} />

      <fieldset>
        <legend>Sessões (horário de {cidades.find((c) => c.slug === cidade)?.nome})</legend>
        {sessoes.map((chave, indice) => (
          <div key={chave} className="sessao">
            <label>
              Início da Sessão {indice + 1}
              <input name="inicio" type="datetime-local" required />
            </label>
            <label>
              Fim (opcional)
              <input name="fim" type="datetime-local" />
            </label>
            {sessoes.length > 1 && (
              <button type="button" onClick={() => setSessoes(sessoes.filter((s) => s !== chave))}>
                Remover Sessão {indice + 1}
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={() => setSessoes([...sessoes, Math.max(...sessoes) + 1])}>
          Adicionar Sessão
        </button>
      </fieldset>

      {estado.erro && <p role="alert">{estado.erro}</p>}
      <button type="submit" disabled={publicando}>
        {publicando ? "Publicando…" : "Publicar Evento"}
      </button>
    </form>
  );
}

function EscolhaDeLocal({ cidade, regioes }: { cidade: string; regioes: string[] }) {
  const [busca, setBusca] = useState("");
  const [resultado, setResultado] = useState<{ salvos: LocalSalvo[]; encontrados: LocalEncontrado[] } | null>(null);
  const [escolha, setEscolhaAtual] = useState<string>("");
  const [regiao, setRegiao] = useState("");
  const setEscolha = (nova: string) => {
    setEscolhaAtual(nova);
    setRegiao("");
  };
  const [procurando, iniciar] = useTransition();

  const procurar = () =>
    iniciar(async () => {
      setResultado(await procurarLocais(cidade, busca));
      setEscolha("");
    });

  const encontrado = resultado?.encontrados.find((local) => `encontrado:${local.googlePlaceId}` === escolha);
  const local: LocalDoEvento | null = escolha.startsWith("salvo:")
    ? { tipo: "salvo", id: Number(escolha.slice("salvo:".length)) }
    : encontrado
      ? { tipo: "encontrado", local: encontrado, regiao: regiao || null }
      : escolha === "texto"
        ? { tipo: "texto", texto: busca }
        : null;

  return (
    <fieldset>
      <legend>Local</legend>
      <input type="hidden" name="local" value={local ? JSON.stringify(local) : ""} />
      <label>
        Buscar Local
        <input
          value={busca}
          onChange={(evento) => setBusca(evento.target.value)}
          onKeyDown={(evento) => {
            if (evento.key === "Enter") {
              evento.preventDefault();
              procurar();
            }
          }}
        />
      </label>
      <button type="button" onClick={procurar} disabled={procurando || !busca.trim()}>
        {procurando ? "Buscando…" : "Buscar"}
      </button>
      {resultado && (
        <div role="radiogroup" aria-label="Resultados da busca de Local">
          {resultado.salvos.map((salvo) => (
            <label key={salvo.id} className="opcao">
              <input
                type="radio"
                name="escolha-local"
                checked={escolha === `salvo:${salvo.id}`}
                onChange={() => setEscolha(`salvo:${salvo.id}`)}
              />{" "}
              {salvo.nome} ({salvo.municipio}) · já cadastrado
            </label>
          ))}
          {resultado.encontrados.map((achado) => (
            <label key={achado.googlePlaceId} className="opcao">
              <input
                type="radio"
                name="escolha-local"
                checked={escolha === `encontrado:${achado.googlePlaceId}`}
                onChange={() => setEscolha(`encontrado:${achado.googlePlaceId}`)}
              />{" "}
              {achado.nome}, {achado.endereco}
            </label>
          ))}
          <label className="opcao">
            <input
              type="radio"
              name="escolha-local"
              checked={escolha === "texto"}
              onChange={() => setEscolha("texto")}
            />{" "}
            {resultado.salvos.length + resultado.encontrados.length === 0 ? "Nada encontrado. " : ""}Usar “{busca}”
            como texto livre
          </label>
        </div>
      )}
      {encontrado && regioes.length > 0 && (
        <label>
          Região
          <select value={regiao} onChange={(evento) => setRegiao(evento.target.value)}>
            <option value="">Sem Região</option>
            {regioes.map((nome) => (
              <option key={nome}>{nome}</option>
            ))}
          </select>
        </label>
      )}
    </fieldset>
  );
}
