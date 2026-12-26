import type { SupabaseClient } from "@supabase/supabase-js";
import { horarioNoFuso, instanteNoFuso } from "@/lib/fuso";
import type { StatusDoEvento } from "./consultar-agenda";

export type EventoParecido = {
  id: number;
  titulo: string;
  status: StatusDoEvento;
  sessao: { inicio: Date; local: string } | null;
};

type Coordenadas = { latitude: number | null; longitude: number | null };
type LinhaDoRascunho = {
  titulo: string;
  local_texto: string | null;
  sessoes: { inicio: string }[];
  cidade_id: number;
  cidade: { fuso_horario: string };
};
type LinhaDaSessao = {
  inicio: string;
  local_texto: string | null;
  local: ({ nome: string } & Coordenadas) | null;
  evento: { id: number; titulo: string; status: StatusDoEvento };
};

// É melhor sugerir demais que esconder uma duplicata: quem decide é o Curador.
const TITULO_PARECIDO = 0.5;
// Mais estrito, para "Teatro Riachuelo" não casar com "Teatro Alberto Maranhão".
const LOCAL_PARECIDO = 0.6;
const METROS_DE_UM_LOCAL_PROXIMO = 300;
// Cada dia vira um filtro na URL da consulta; bastam os primeiros de uma temporada longa.
const MAXIMO_DE_DIAS = 30;

/** Eventos da mesma Cidade com Sessão no mesmo dia, Local igual ou próximo e título parecido com o do Rascunho. */
export async function sugerirDuplicatas({
  supabase,
  rascunhoId,
}: {
  supabase: SupabaseClient;
  rascunhoId: number;
}): Promise<EventoParecido[]> {
  const { data: rascunho, error } = await supabase
    .from("rascunho")
    .select("titulo, local_texto, sessoes, cidade_id, cidade(fuso_horario)")
    .eq("id", rascunhoId)
    .maybeSingle()
    .overrideTypes<LinhaDoRascunho, { merge: false }>();
  if (error) throw error;
  if (!rascunho || rascunho.sessoes.length === 0) return [];

  const fuso = rascunho.cidade.fuso_horario;
  const dias = [...new Set(rascunho.sessoes.map((sessao) => sessao.inicio.slice(0, 10)))].sort().slice(0, MAXIMO_DE_DIAS);
  const { data: sessoes, error: erroSessoes } = await supabase
    .from("sessao")
    .select("inicio, local_texto, local(nome, latitude, longitude), evento!inner(id, titulo, status)")
    .eq("evento.cidade_id", rascunho.cidade_id)
    .or(dias.map((dia) => noDia(dia, fuso)).join(","))
    .order("inicio")
    .overrideTypes<LinhaDaSessao[], { merge: false }>();
  if (erroSessoes) throw erroSessoes;

  const comTituloParecido = sessoes
    .map((sessao) => ({ sessao, semelhanca: semelhanca(rascunho.titulo, sessao.evento.titulo) }))
    .filter((candidata) => candidata.semelhanca >= TITULO_PARECIDO);
  if (comTituloParecido.length === 0) return [];

  const noMesmoLugar = await comparadorDeLocal(supabase, rascunho.cidade_id, rascunho.local_texto);
  const parecidos = new Map<number, EventoParecido>();
  for (const { sessao } of comTituloParecido.sort((a, b) => b.semelhanca - a.semelhanca)) {
    if (parecidos.has(sessao.evento.id) || !noMesmoLugar(sessao)) continue;
    parecidos.set(sessao.evento.id, { ...sessao.evento, sessao: resumir(sessao) });
  }
  return [...parecidos.values()];
}

/** Busca por título, para a Atualização de um Evento que mudou de dia e por isso não é sugerido. */
export async function buscarEventosPorTitulo({
  supabase,
  cidade,
  texto,
}: {
  supabase: SupabaseClient;
  cidade: string;
  texto: string;
}): Promise<EventoParecido[]> {
  const termo = texto.trim().replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
  if (!termo) return [];
  const { data, error } = await supabase
    .from("evento")
    .select("id, titulo, status, cidade!inner(slug), sessao(inicio, local_texto, local(nome, latitude, longitude))")
    .eq("cidade.slug", cidade)
    .ilike("titulo", `%${termo}%`)
    .order("id", { ascending: false })
    .order("inicio", { referencedTable: "sessao" })
    .limit(10)
    .overrideTypes<(LinhaDaSessao["evento"] & { sessao: Omit<LinhaDaSessao, "evento">[] })[], { merge: false }>();
  if (error) throw error;
  return data.map(({ id, titulo, status, sessao }) => ({
    id,
    titulo,
    status,
    sessao: sessao[0] ? resumir(sessao[0]) : null,
  }));
}

function resumir(sessao: Omit<LinhaDaSessao, "evento">) {
  return { inicio: new Date(sessao.inicio), local: nomeDoLocal(sessao) };
}

function nomeDoLocal(sessao: Omit<LinhaDaSessao, "evento">): string {
  return sessao.local?.nome ?? sessao.local_texto ?? "";
}

function noDia(dia: string, fuso: string): string {
  const seguinte = new Date(Date.parse(`${dia}T00:00Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const inicio = instanteNoFuso(`${dia}T00:00`, fuso).toISOString();
  const fim = instanteNoFuso(`${seguinte}T00:00`, fuso).toISOString();
  return `and(inicio.gte.${inicio},inicio.lt.${fim})`;
}

/**
 * O Rascunho só tem o local em texto. Para medir distância, o texto é ligado aos Locais já cadastrados de
 * nome parecido. Sem local no Rascunho, não há o que comparar e o Local não elimina ninguém.
 */
async function comparadorDeLocal(supabase: SupabaseClient, cidadeId: number, texto: string | null) {
  if (!texto?.trim()) return () => true;
  const { data, error } = await supabase
    .from("local")
    .select("nome, latitude, longitude")
    .eq("cidade_id", cidadeId)
    .not("latitude", "is", null)
    .order("id");
  if (error) throw error;
  const conhecidos = data.filter((local) => semelhanca(texto, local.nome) >= LOCAL_PARECIDO);
  return (sessao: LinhaDaSessao) =>
    semelhanca(texto, nomeDoLocal(sessao)) >= LOCAL_PARECIDO ||
    conhecidos.some((local) => sessao.local && metrosEntre(local, sessao.local) <= METROS_DE_UM_LOCAL_PROXIMO);
}

const PALAVRAS_VAZIAS = new Set(["a", "o", "as", "os", "e", "de", "da", "do", "das", "dos", "na", "no", "nas", "nos", "em", "com", "para"]);

function palavras(texto: string): Set<string> {
  const semAcento = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return new Set((semAcento.match(/[\p{L}\p{N}]+/gu) ?? []).filter((palavra) => !PALAVRAS_VAZIAS.has(palavra)));
}

/** Fração das palavras do texto mais curto que aparecem no outro: "Forró" e "Forró na Ribeira" dão 1. */
function semelhanca(a: string, b: string): number {
  const [menor, maior] = [palavras(a), palavras(b)].sort((x, y) => x.size - y.size);
  if (menor.size === 0) return 0;
  return [...menor].filter((palavra) => maior.has(palavra)).length / menor.size;
}

function metrosEntre(a: Coordenadas, b: Coordenadas): number {
  if (a.latitude === null || a.longitude === null || b.latitude === null || b.longitude === null) return Infinity;
  const rad = (graus: number) => (graus * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * Ponto de partida das Sessões de uma Atualização: as do Rascunho trocam as do mesmo dia, e as de outros
 * dias continuam, para um post sobre uma só data não apagar o resto do Evento.
 */
export function juntarSessoes(
  atuais: { inicio: Date; fim: Date | null }[],
  doRascunho: { inicio: string; fim: string | null }[],
  fuso: string,
): { inicio: string; fim: string | null }[] {
  const diasDoRascunho = new Set(doRascunho.map((sessao) => sessao.inicio.slice(0, 10)));
  return atuais
    .map(({ inicio, fim }) => ({ inicio: horarioNoFuso(inicio, fuso), fim: fim && horarioNoFuso(fim, fuso) }))
    .filter((sessao) => !diasDoRascunho.has(sessao.inicio.slice(0, 10)))
    .concat(doRascunho)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
}
