import type { SupabaseClient } from "@supabase/supabase-js";
import type { Relogio } from "@/lib/relogio";

export type StatusDoEvento = "confirmado" | "adiado" | "cancelado";

export type SessaoNaAgenda = {
  inicio: Date;
  fim: Date | null;
  local: { nome: string; municipio: string | null };
  evento: {
    id: number;
    titulo: string;
    status: StatusDoEvento;
    formato: string;
    categorias: string[];
  };
};

export type Agenda = {
  cidade: { slug: string; nome: string; fusoHorario: string };
  sessoes: SessaoNaAgenda[];
};

type LinhaDaSessao = {
  inicio: string;
  fim: string | null;
  local_texto: string | null;
  local: { nome: string; municipio: string } | null;
  evento: {
    id: number;
    titulo: string;
    status: StatusDoEvento;
    formato: { nome: string };
    categoria: { nome: string }[];
  };
};

export async function consultarAgenda({
  supabase,
  relogio,
  cidade: slug,
}: {
  supabase: SupabaseClient;
  relogio: Relogio;
  cidade: string;
}): Promise<Agenda | null> {
  const { data: cidade, error: erroCidade } = await supabase
    .from("cidade")
    .select("id, slug, nome, fuso_horario")
    .eq("slug", slug)
    .maybeSingle();
  if (erroCidade) throw erroCidade;
  if (!cidade) return null;

  const { data, error } = await supabase
    .from("sessao")
    .select(
      "inicio, fim, local_texto, local(nome, municipio), evento!inner(id, titulo, status, formato(nome), categoria(nome))",
    )
    .eq("evento.cidade_id", cidade.id)
    .or(sessaoNaoTerminouAte(relogio.agora()))
    .order("inicio")
    .overrideTypes<LinhaDaSessao[], { merge: false }>();
  if (error) throw error;

  return {
    cidade: { slug: cidade.slug, nome: cidade.nome, fusoHorario: cidade.fuso_horario },
    sessoes: data.map((linha) => ({
      inicio: new Date(linha.inicio),
      fim: linha.fim ? new Date(linha.fim) : null,
      local: linha.local ?? { nome: linha.local_texto ?? "", municipio: null },
      evento: {
        id: linha.evento.id,
        titulo: linha.evento.titulo,
        status: linha.evento.status,
        formato: linha.evento.formato.nome,
        categorias: linha.evento.categoria.map((categoria) => categoria.nome).sort((a, b) => a.localeCompare(b, "pt-BR")),
      },
    })),
  };
}

// Sem horário de fim, a Sessão passa quando começa.
function sessaoNaoTerminouAte(instante: Date): string {
  const iso = instante.toISOString();
  return `fim.gte.${iso},and(fim.is.null,inicio.gte.${iso})`;
}
