"use client";

import { startTransition, useActionState, useState, useTransition, type ReactNode } from "react";
import type { LocalEncontrado, LocalSalvo } from "@/casos-de-uso/buscar-locais";
import type { StatusDoEvento } from "@/casos-de-uso/consultar-agenda";
import type { LocalDoEvento } from "@/casos-de-uso/criar-evento";
import { classificacoesIndicativas, recursosDeAcessibilidade } from "@/casos-de-uso/extrair-rascunhos";
import type { CidadeCurada } from "@/casos-de-uso/membros";
import type { Rascunho } from "@/casos-de-uso/revisao";
import { nomeDoStatus } from "@/lib/formatar";
import type { CampoDoEvento } from "../ler-evento";
import { procurarLocais, publicarEvento, type EstadoDoEvento } from "./acoes";

export type ValoresIniciais = Omit<Rascunho, "id" | "cidade" | "post">;

/** O Evento publicado, como o Curador o vê ao lado de cada campo de uma Atualização. */
export type EventoAtual = { status: StatusDoEvento; valores: Record<CampoDoEvento, string>; temFlyerNovo: boolean };

type Props = {
  cidades: CidadeCurada[];
  cidadeInicial: string;
  formatos: string[];
  categorias: string[];
  regioesPorCidade: Record<string, string[]>;
  inicial?: ValoresIniciais;
  /** Na Revisão o flyer vem do Post, então o campo de URL some. */
  acao?: (estado: EstadoDoEvento, formulario: FormData) => Promise<EstadoDoEvento>;
  rotulo?: string;
  /** Numa Atualização, só os campos marcados são enviados. */
  atual?: EventoAtual;
};

export function FormularioDeEvento({
  cidades,
  cidadeInicial,
  formatos,
  categorias,
  regioesPorCidade,
  inicial,
  acao,
  rotulo = "Publicar Evento",
  atual,
}: Props) {
  const [estado, publicar, publicando] = useActionState<EstadoDoEvento, FormData>(acao ?? publicarEvento, {});
  const [cidade, setCidade] = useState(cidadeInicial);
  const sessoesIniciais = inicial?.sessoes ?? [];
  const [sessoes, setSessoes] = useState(sessoesIniciais.length > 0 ? sessoesIniciais.map((_, indice) => indice) : [0]);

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
      {atual && <MudancasDoEvento atual={atual} />}
      <Campo campo="titulo" nome="o título" atual={atual}>
        <label>
          Título
          <input name="titulo" required defaultValue={inicial?.titulo} />
        </label>
      </Campo>
      <Campo campo="descricao" nome="a descrição" atual={atual}>
        <label>
          Descrição
          <textarea name="descricao" rows={4} defaultValue={inicial?.descricao} />
        </label>
      </Campo>
      {!acao && (
        <label>
          Imagem (URL do flyer)
          <input name="imagem" type="url" />
        </label>
      )}
      <Campo campo="formato" nome="o Formato" atual={atual}>
        <label>
          Formato
          <select name="formato" required defaultValue={inicial?.formato ?? ""}>
            <option value="" disabled>
              Escolha
            </option>
            {formatos.map((formato) => (
              <option key={formato}>{formato}</option>
            ))}
          </select>
        </label>
      </Campo>
      <Campo campo="categorias" nome="as Categorias" atual={atual}>
        <fieldset>
          <legend>Categorias</legend>
          {categorias.map((categoria) => (
            <label key={categoria} className="opcao">
              <input
                type="checkbox"
                name="categoria"
                value={categoria}
                defaultChecked={inicial?.categorias.includes(categoria)}
              />{" "}
              {categoria}
            </label>
          ))}
        </fieldset>
      </Campo>

      <Campo campo="local" nome="o Local de todas as Sessões" atual={atual}>
        <EscolhaDeLocal
          key={cidade}
          cidade={cidade}
          regioes={regioesPorCidade[cidade] ?? []}
          localInicial={inicial?.local ?? ""}
        />
      </Campo>

      <Campo campo="sessoes" nome="as Sessões" atual={atual}>
        <fieldset>
          <legend>Sessões (horário de {cidades.find((c) => c.slug === cidade)?.nome})</legend>
          {sessoes.map((chave, indice) => (
            <div key={chave} className="sessao">
              <label>
                Início da Sessão {indice + 1}
                <input name="inicio" type="datetime-local" required defaultValue={sessoesIniciais[chave]?.inicio} />
              </label>
              <label>
                Fim (opcional)
                <input name="fim" type="datetime-local" defaultValue={sessoesIniciais[chave]?.fim ?? undefined} />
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
      </Campo>

      <CamposNaoInformados inicial={inicial} atual={atual} />

      {estado.erro && <p role="alert">{estado.erro}</p>}
      <button type="submit" disabled={publicando}>
        {publicando ? "Publicando…" : rotulo}
      </button>
    </form>
  );
}

/** Numa Atualização, o campo só vale se marcado: desabilitado, o navegador não o valida nem o envia. */
function Campo({
  campo,
  nome,
  atual,
  children,
}: {
  campo: CampoDoEvento;
  nome: string;
  atual?: EventoAtual;
  children: ReactNode;
}) {
  if (!atual) return children;
  return (
    <Mudanca campo={campo} nome={nome} hoje={atual.valores[campo]}>
      {children}
    </Mudanca>
  );
}

function Mudanca({ campo, nome, hoje, children }: { campo: string; nome: string; hoje?: string; children?: ReactNode }) {
  const [marcado, setMarcado] = useState(false);
  return (
    <div className="mudanca">
      <label className="opcao">
        <input
          type="checkbox"
          name="aplicar"
          value={campo}
          checked={marcado}
          onChange={(evento) => setMarcado(evento.target.checked)}
        />{" "}
        Mudar {nome}
      </label>
      {hoje !== undefined && <p className="hoje">Hoje: {hoje || "não informado"}</p>}
      {children && (
        <fieldset disabled={!marcado} aria-label={`Mudar ${nome}`}>
          {children}
        </fieldset>
      )}
    </div>
  );
}

/** O que só existe num Evento já publicado: o Status e a troca do flyer. */
function MudancasDoEvento({ atual }: { atual: EventoAtual }) {
  return (
    <>
      <Mudanca campo="status" nome="o Status" hoje={nomeDoStatus[atual.status]}>
        <label>
          Status do Evento
          <select name="status" defaultValue={atual.status}>
            {Object.entries(nomeDoStatus).map(([status, nome]) => (
              <option key={status} value={status}>
                {nome}
              </option>
            ))}
          </select>
        </label>
      </Mudanca>
      {atual.temFlyerNovo && <Mudanca campo="flyer" nome="a imagem para o flyer deste post" />}
    </>
  );
}

/** Vazio quer dizer "não informado". */
function CamposNaoInformados({ inicial, atual }: { inicial?: ValoresIniciais; atual?: EventoAtual }) {
  const espacoKids = inicial?.espacoKids;
  return (
    <>
      <Campo campo="classificacao" nome="a classificação indicativa" atual={atual}>
        <label>
          Classificação indicativa
          <select name="classificacao" defaultValue={inicial?.classificacaoIndicativa ?? ""}>
            <option value="">Não informado</option>
            {classificacoesIndicativas.map((classificacao) => (
              <option key={classificacao} value={classificacao}>
                {classificacao === "L" ? "Livre" : `${classificacao} anos`}
              </option>
            ))}
          </select>
        </label>
      </Campo>
      <Campo campo="espacoKids" nome="o espaço kids" atual={atual}>
        <label>
          Espaço kids
          <select name="espaco-kids" defaultValue={espacoKids == null ? "" : espacoKids ? "sim" : "nao"}>
            <option value="">Não informado</option>
            <option value="sim">Sim</option>
            <option value="nao">Não</option>
          </select>
        </label>
      </Campo>
      <Campo campo="acessibilidade" nome="a Acessibilidade do Evento" atual={atual}>
        <fieldset>
          <legend>Acessibilidade do Evento (nada marcado: não informado)</legend>
          {recursosDeAcessibilidade.map((recurso) => (
            <label key={recurso} className="opcao">
              <input
                type="checkbox"
                name="acessibilidade"
                value={recurso}
                defaultChecked={inicial?.acessibilidade?.includes(recurso)}
              />{" "}
              {recurso}
            </label>
          ))}
        </fieldset>
      </Campo>
      <Campo campo="redes" nome="as redes" atual={atual}>
        <label>
          Redes (uma por linha; vazio: não informado)
          <textarea name="redes" rows={2} defaultValue={inicial?.redes?.join("\n")} />
        </label>
      </Campo>
    </>
  );
}

function EscolhaDeLocal({ cidade, regioes, localInicial }: { cidade: string; regioes: string[]; localInicial: string }) {
  const [busca, setBusca] = useState(localInicial);
  const [resultado, setResultado] = useState<{ salvos: LocalSalvo[]; encontrados: LocalEncontrado[] } | null>(
    localInicial ? { salvos: [], encontrados: [] } : null,
  );
  const [buscou, setBuscou] = useState(false);
  const [escolha, setEscolhaAtual] = useState<string>(localInicial ? "texto" : "");
  const [regiao, setRegiao] = useState("");
  const setEscolha = (nova: string) => {
    setEscolhaAtual(nova);
    setRegiao("");
  };
  const [procurando, iniciar] = useTransition();

  const procurar = () =>
    iniciar(async () => {
      setResultado(await procurarLocais(cidade, busca));
      setBuscou(true);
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
            {buscou && resultado.salvos.length + resultado.encontrados.length === 0 ? "Nada encontrado. " : ""}Usar “{busca}”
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
