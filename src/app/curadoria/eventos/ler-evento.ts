import type { DadosDoEvento, LocalDoEvento } from "@/casos-de-uso/criar-evento";
import { classificacoesIndicativas, recursosDeAcessibilidade } from "@/casos-de-uso/extrair-rascunhos";
import type { Mudancas } from "@/casos-de-uso/revisao";

type Lido<T> = { dados: T } | { erro: string };
type Leitor = (formulario: FormData) => Lido<Mudancas>;

const texto = (formulario: FormData, campo: string) => String(formulario.get(campo) ?? "").trim();

const doConjunto = <T extends string>(valor: string, conjunto: readonly T[]): T | null =>
  conjunto.find((item) => item === valor) ?? null;

/** Um leitor por campo do formulário, na ordem em que os erros aparecem. */
const leitores = {
  titulo: (formulario) => {
    const titulo = texto(formulario, "titulo");
    return titulo ? { dados: { titulo } } : { erro: "Informe o título." };
  },
  descricao: (formulario) => ({ dados: { descricao: texto(formulario, "descricao") } }),
  formato: (formulario) => {
    const formato = texto(formulario, "formato");
    return formato ? { dados: { formato } } : { erro: "Escolha o Formato." };
  },
  categorias: (formulario) => {
    const categorias = formulario.getAll("categoria").map(String);
    return categorias.length > 0 ? { dados: { categorias } } : { erro: "Escolha ao menos uma Categoria." };
  },
  local: (formulario) => {
    const local = JSON.parse(texto(formulario, "local") || "null") as LocalDoEvento | null;
    if (!local || (local.tipo === "texto" && !local.texto.trim())) return { erro: "Informe o Local." };
    return { dados: { local } };
  },
  sessoes: (formulario) => {
    const fins = formulario.getAll("fim").map(String);
    const sessoes = formulario
      .getAll("inicio")
      .map((inicio, indice) => ({ inicio: String(inicio), fim: fins[indice] || undefined }))
      .filter((sessao) => sessao.inicio);
    if (sessoes.length === 0) return { erro: "Informe ao menos uma Sessão." };
    if (sessoes.some((sessao) => sessao.fim && sessao.fim <= sessao.inicio)) {
      return { erro: "O fim de cada Sessão precisa ser depois do início." };
    }
    return { dados: { sessoes } };
  },
  classificacao: (formulario) => ({
    dados: { classificacaoIndicativa: doConjunto(texto(formulario, "classificacao"), classificacoesIndicativas) },
  }),
  espacoKids: (formulario) => {
    const espacoKids = texto(formulario, "espaco-kids");
    return { dados: { espacoKids: espacoKids === "sim" ? true : espacoKids === "nao" ? false : null } };
  },
  acessibilidade: (formulario) => {
    const acessibilidade = formulario
      .getAll("acessibilidade")
      .map((recurso) => doConjunto(String(recurso), recursosDeAcessibilidade))
      .filter((recurso) => recurso !== null);
    return { dados: { acessibilidade: acessibilidade.length > 0 ? acessibilidade : null } };
  },
  redes: (formulario) => {
    const redes = texto(formulario, "redes")
      .split("\n")
      .map((rede) => rede.trim())
      .filter(Boolean);
    return { dados: { redes: redes.length > 0 ? redes : null } };
  },
} satisfies Record<string, Leitor>;

export type CampoDoEvento = keyof typeof leitores;

function lerCampos(formulario: FormData, campos: CampoDoEvento[]): Lido<Mudancas> {
  const dados: Mudancas = {};
  for (const campo of campos) {
    const lido: Lido<Mudancas> = leitores[campo](formulario);
    if ("erro" in lido) return lido;
    Object.assign(dados, lido.dados);
  }
  return { dados };
}

const todosOsCampos = Object.keys(leitores) as CampoDoEvento[];

/** Lê e valida o formulário de Evento (criação manual e Revisão de Rascunho). */
export function lerEvento(formulario: FormData): Lido<DadosDoEvento> {
  const lido = lerCampos(formulario, todosOsCampos);
  if ("erro" in lido) return lido;
  return {
    dados: {
      ...(lido.dados as Omit<DadosDoEvento, "cidade" | "imagemUrl">),
      cidade: texto(formulario, "cidade"),
      imagemUrl: texto(formulario, "imagem") || null,
    },
  };
}

/** Lê e valida só os campos que o Curador marcou para mudar no Evento publicado. */
export function lerMudancas(formulario: FormData): Lido<Mudancas> {
  const marcados = formulario.getAll("aplicar").map(String);
  if (marcados.length === 0) return { erro: "Marque ao menos uma mudança para aplicar." };
  const lido = lerCampos(formulario, todosOsCampos.filter((campo) => marcados.includes(campo)));
  if ("erro" in lido) return lido;
  const mudancas = lido.dados;
  if (marcados.includes("status")) {
    const status = doConjunto(texto(formulario, "status"), ["confirmado", "adiado", "cancelado"]);
    if (!status) return { erro: "Escolha o Status do Evento." };
    mudancas.status = status;
  }
  if (marcados.includes("flyer")) mudancas.flyer = true;
  return { dados: mudancas };
}
