import type { SupabaseClient } from "@supabase/supabase-js";
import { instanteNoFuso } from "@/lib/fuso";
import type { LocalEncontrado } from "./buscar-locais";
import type { ClassificacaoIndicativa, RecursoDeAcessibilidade } from "./revisao";

export type LocalDoEvento =
  | { tipo: "texto"; texto: string }
  | { tipo: "salvo"; id: number }
  | { tipo: "encontrado"; local: LocalEncontrado; regiao: string | null };

export type DadosDoEvento = {
  cidade: string;
  titulo: string;
  descricao?: string;
  imagemUrl?: string | null;
  formato: string;
  categorias: string[];
  local: LocalDoEvento;
  sessoes: { inicio: string; fim?: string }[];
  /** null = "não informado". */
  classificacaoIndicativa?: ClassificacaoIndicativa | null;
  espacoKids?: boolean | null;
  acessibilidade?: RecursoDeAcessibilidade[] | null;
  redes?: string[] | null;
};

export const RLS_RECUSOU = "42501";

export class SemPermissao extends Error {
  constructor() {
    super("Você não tem permissão para curar esta Cidade.");
  }
}

export async function criarEvento({
  supabase,
  dados,
}: {
  supabase: SupabaseClient;
  dados: DadosDoEvento;
}): Promise<{ id: number }> {
  const { data: id, error } = await supabase.rpc("criar_evento", { dados: await montarEvento(supabase, dados) });
  if (error) throw error.code === RLS_RECUSOU ? new SemPermissao() : error;
  return { id };
}

/** Resolve Cidade, Formato, Categorias e Local e converte as Sessões para o fuso da Cidade. */
export async function montarEvento(supabase: SupabaseClient, dados: DadosDoEvento): Promise<Record<string, unknown>> {
  const cidade = await buscarUm(
    supabase.from("cidade").select("id, fuso_horario").eq("slug", dados.cidade).maybeSingle(),
  );
  const formato = await buscarUm(supabase.from("formato").select("id").eq("nome", dados.formato).maybeSingle());
  const { data: categorias, error } = await supabase.from("categoria").select("id").in("nome", dados.categorias);
  if (error) throw error;

  const local =
    dados.local.tipo === "texto"
      ? { local_id: null, local_texto: dados.local.texto }
      : { local_id: await idDoLocal(supabase, cidade.id, dados.local), local_texto: null };

  const noFuso = (horario: string) => instanteNoFuso(horario, cidade.fuso_horario).toISOString();
  return {
    cidade_id: cidade.id,
    formato_id: formato.id,
    titulo: dados.titulo,
    descricao: dados.descricao ?? "",
    imagem_url: dados.imagemUrl ?? null,
    categorias: categorias.map((categoria) => categoria.id),
    ...local,
    sessoes: dados.sessoes.map((sessao) => ({
      inicio: noFuso(sessao.inicio),
      fim: sessao.fim ? noFuso(sessao.fim) : null,
    })),
    classificacao_indicativa: dados.classificacaoIndicativa ?? null,
    espaco_kids: dados.espacoKids ?? null,
    acessibilidade: dados.acessibilidade ?? null,
    redes: dados.redes ?? null,
  };
}

async function idDoLocal(
  supabase: SupabaseClient,
  cidadeId: number,
  local: Exclude<LocalDoEvento, { tipo: "texto" }>,
): Promise<number> {
  if (local.tipo === "salvo") return local.id;

  const { data: existente, error } = await supabase
    .from("local")
    .select("id")
    .eq("cidade_id", cidadeId)
    .eq("google_place_id", local.local.googlePlaceId)
    .maybeSingle();
  if (error) throw error;
  if (existente) return existente.id;

  const regiao = local.regiao
    ? await buscarUm(
        supabase.from("regiao").select("id").eq("cidade_id", cidadeId).eq("nome", local.regiao).maybeSingle(),
      )
    : null;
  const { data: novo, error: erroNovo } = await supabase
    .from("local")
    .insert({
      cidade_id: cidadeId,
      regiao_id: regiao?.id ?? null,
      google_place_id: local.local.googlePlaceId,
      nome: local.local.nome,
      endereco: local.local.endereco,
      municipio: local.local.municipio,
      latitude: local.local.latitude,
      longitude: local.local.longitude,
    })
    .select("id")
    .single();
  if (erroNovo) throw erroNovo.code === RLS_RECUSOU ? new SemPermissao() : erroNovo;
  return novo.id;
}

async function buscarUm<T>(consulta: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await consulta;
  if (error) throw error;
  if (!data) throw new Error("não encontrado");
  return data;
}
