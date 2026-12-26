import type { SupabaseClient } from "@supabase/supabase-js";
import type { StatusDoEvento } from "./consultar-agenda";
import { montarEvento, RLS_RECUSOU, SemPermissao, type DadosDoEvento } from "./criar-evento";
import type { classificacoesIndicativas, recursosDeAcessibilidade } from "./extrair-rascunhos";
import type { ArmazemDeImagens } from "./imagens";

export type StatusDoPost = "pendente" | "processado" | "descartado";
export type ClassificacaoIndicativa = (typeof classificacoesIndicativas)[number];
export type RecursoDeAcessibilidade = (typeof recursosDeAcessibilidade)[number];

export type RascunhoNaFila = { id: number; titulo: string; primeiraSessao: string | null; perfil: string };

export type Rascunho = {
  id: number;
  cidade: string;
  titulo: string;
  descricao: string;
  formato: string | null;
  categorias: string[];
  local: string | null;
  sessoes: { inicio: string; fim: string | null }[];
  classificacaoIndicativa: ClassificacaoIndicativa | null;
  espacoKids: boolean | null;
  acessibilidade: RecursoDeAcessibilidade[] | null;
  redes: string[] | null;
  post: { perfil: string; link: string | null; legenda: string | null; imagemUrl: string | null };
};

export type PostNaLista = { id: number; perfil: string; link: string | null; status: StatusDoPost; coletadoEm: Date };

type LinhaDoRascunho = {
  id: number;
  titulo: string;
  descricao: string;
  formato: string | null;
  categorias: string[];
  local_texto: string | null;
  sessoes: { inicio: string; fim: string | null }[];
  classificacao_indicativa: ClassificacaoIndicativa | null;
  espaco_kids: boolean | null;
  acessibilidade: RecursoDeAcessibilidade[] | null;
  redes: string[] | null;
  cidade: { slug: string };
  post_coletado: { perfil: string; link: string | null; legenda: string | null; imagem: string | null };
};

/** Fila de Revisão da Cidade, pela primeira Sessão; Rascunhos sem Sessão vão para o fim. */
export async function listarRevisao({
  supabase,
  cidade,
}: {
  supabase: SupabaseClient;
  cidade: string;
}): Promise<RascunhoNaFila[]> {
  const { data, error } = await supabase
    .from("rascunho")
    .select("id, titulo, sessoes, post_coletado(perfil), cidade!inner(slug)")
    .eq("cidade.slug", cidade)
    .order("id")
    .overrideTypes<Pick<LinhaDoRascunho, "id" | "titulo" | "sessoes" | "post_coletado">[], { merge: false }>();
  if (error) throw error;
  return data
    .map((linha) => ({
      id: linha.id,
      titulo: linha.titulo,
      primeiraSessao: linha.sessoes.map((sessao) => sessao.inicio).sort()[0] ?? null,
      perfil: linha.post_coletado.perfil,
    }))
    .sort((a, b) => (a.primeiraSessao ?? "\uffff").localeCompare(b.primeiraSessao ?? "\uffff"));
}

export async function consultarRascunho({
  supabase,
  armazem,
  id,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  id: number;
}): Promise<Rascunho | null> {
  const { data, error } = await supabase
    .from("rascunho")
    .select(
      "id, titulo, descricao, formato, categorias, local_texto, sessoes, classificacao_indicativa, espaco_kids, acessibilidade, redes, cidade(slug), post_coletado(perfil, link, legenda, imagem)",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<LinhaDoRascunho, { merge: false }>();
  if (error) throw error;
  if (!data) return null;
  const post = data.post_coletado;
  return {
    id: data.id,
    cidade: data.cidade.slug,
    titulo: data.titulo,
    descricao: data.descricao,
    formato: data.formato,
    categorias: data.categorias,
    local: data.local_texto,
    sessoes: data.sessoes,
    classificacaoIndicativa: data.classificacao_indicativa,
    espacoKids: data.espaco_kids,
    acessibilidade: data.acessibilidade,
    redes: data.redes,
    post: {
      perfil: post.perfil,
      link: post.link,
      legenda: post.legenda,
      imagemUrl: post.imagem ? await armazem.enderecoDoPost(post.imagem) : null,
    },
  };
}

export async function listarPosts({
  supabase,
  cidade,
}: {
  supabase: SupabaseClient;
  cidade: string;
}): Promise<PostNaLista[]> {
  const { data, error } = await supabase
    .from("post_coletado")
    .select("id, perfil, link, status, coletado_em, cidade!inner(slug)")
    .eq("cidade.slug", cidade)
    // Pendentes primeiro (ordem do enum), para o "Extrair de novo" não sumir da lista.
    .order("status")
    .order("coletado_em", { ascending: false })
    .order("id", { ascending: false })
    .limit(50);
  if (error) throw error;
  return data.map((post) => ({
    id: post.id,
    perfil: post.perfil,
    link: post.link,
    status: post.status,
    coletadoEm: new Date(post.coletado_em),
  }));
}

const NAO_ENCONTRADO = "P0002";

export class RascunhoNaoEncontrado extends Error {
  constructor() {
    super("Rascunho não encontrado. Talvez outra pessoa já tenha feito a Revisão.");
  }
}

/** Publica o Rascunho corrigido pelo Curador como novo Evento, com o flyer copiado para o storage público. */
export async function aprovarRascunho({
  supabase,
  armazem,
  id,
  dados,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  id: number;
  dados: Omit<DadosDoEvento, "imagemUrl">;
}): Promise<{ id: number }> {
  const { postId, imagem } = await postDoRascunho(supabase, id);
  const imagemUrl = imagem ? await armazem.publicarFlyer(imagem) : null;
  const { data: evento, error: erroAprovacao } = await supabase.rpc("aprovar_rascunho", {
    rascunho_id: id,
    dados: await montarEvento(supabase, { ...dados, imagemUrl }),
  });
  if (erroAprovacao) throw erroDaRevisao(erroAprovacao);
  await apagarFlyerRevisado({ supabase, armazem, postId, imagem });
  return { id: evento };
}

/** O Rascunho repete um Evento já publicado: o Post vira mais uma fonte dele, e nada mais muda. */
export async function aprovarComoDuplicata({
  supabase,
  armazem,
  id,
  eventoId,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  id: number;
  eventoId: number;
}): Promise<void> {
  const { postId, imagem } = await postDoRascunho(supabase, id);
  const { error } = await supabase.rpc("aprovar_como_duplicata", { rascunho_id: id, alvo: eventoId });
  if (error) throw erroDaRevisao(error);
  await apagarFlyerRevisado({ supabase, armazem, postId, imagem });
}

export type Mudancas = Partial<Omit<DadosDoEvento, "cidade" | "imagemUrl">> & {
  status?: StatusDoEvento;
  /** Troca a imagem do Evento pelo flyer do Post. */
  flyer?: boolean;
};

/** Aplica ao Evento publicado só as mudanças escolhidas pelo Curador e credita o Post. */
export async function aprovarComoAtualizacao({
  supabase,
  armazem,
  id,
  cidade,
  eventoId,
  mudancas: { status, flyer, ...campos },
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  id: number;
  cidade: string;
  eventoId: number;
  mudancas: Mudancas;
}): Promise<void> {
  const { postId, imagem } = await postDoRascunho(supabase, id);
  const imagemUrl = flyer && imagem ? await armazem.publicarFlyer(imagem) : undefined;
  const { error } = await supabase.rpc("aprovar_como_atualizacao", {
    rascunho_id: id,
    alvo: eventoId,
    mudancas: { ...(await montarEvento(supabase, { ...campos, cidade, imagemUrl })), status },
  });
  if (error) throw erroDaRevisao(error);
  await apagarFlyerRevisado({ supabase, armazem, postId, imagem });
}

export async function rejeitarRascunho({
  supabase,
  armazem,
  id,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  id: number;
}): Promise<void> {
  const { postId, imagem } = await postDoRascunho(supabase, id);
  const { error } = await supabase.rpc("rejeitar_rascunho", { rascunho_id: id });
  if (error) throw erroDaRevisao(error);
  await apagarFlyerRevisado({ supabase, armazem, postId, imagem });
}

async function postDoRascunho(supabase: SupabaseClient, id: number): Promise<{ postId: number; imagem: string | null }> {
  const { data, error } = await supabase
    .from("rascunho")
    .select("post_id, post_coletado(imagem)")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<{ post_id: number; post_coletado: { imagem: string | null } }, { merge: false }>();
  if (error) throw error;
  if (!data) throw new RascunhoNaoEncontrado();
  return { postId: data.post_id, imagem: data.post_coletado.imagem };
}

/** Revisado o último Rascunho, o flyer do Post já não é lido: o dos Eventos aprovados tem cópia pública. */
async function apagarFlyerRevisado({
  supabase,
  armazem,
  postId,
  imagem,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  postId: number;
  imagem: string | null;
}) {
  if (!imagem) return;
  const { count, error } = await supabase
    .from("rascunho")
    .select("id", { count: "exact", head: true })
    .eq("post_id", postId);
  if (error) throw error;
  if (count === 0) await armazem.apagarDoPost(imagem);
}

function erroDaRevisao(erro: { code: string }) {
  if (erro.code === NAO_ENCONTRADO) return new RascunhoNaoEncontrado();
  if (erro.code === RLS_RECUSOU) return new SemPermissao();
  return erro;
}
