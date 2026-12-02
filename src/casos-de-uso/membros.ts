import type { SupabaseClient } from "@supabase/supabase-js";
import { SemPermissao } from "./criar-evento";

export type Papel = "admin" | "curador";
export type CidadeCurada = { slug: string; nome: string; fusoHorario: string };
export type Membro = { email: string; papel: Papel; cidades: CidadeCurada[] };
export type Convite = { email: string; papel: Papel; cidades: string[] };

const RLS_RECUSOU = "42501";

export async function convidarMembro({
  supabase,
  convite,
}: {
  supabase: SupabaseClient;
  convite: Convite;
}): Promise<void> {
  const { error } = await supabase.rpc("convidar_membro", {
    email_convidado: convite.email,
    papel_convidado: convite.papel,
    slugs: convite.cidades,
  });
  if (error) throw error.code === RLS_RECUSOU ? new SemPermissao() : error;
}

export async function consultarMembro({ supabase }: { supabase: SupabaseClient }): Promise<Membro | null> {
  const { data: claims } = await supabase.auth.getClaims();
  const email = claims?.claims.email?.toLowerCase();
  if (!email) return null;

  const { data: membro, error } = await supabase.from("membro").select("papel").eq("email", email).maybeSingle();
  if (error) throw error;
  if (!membro) return null;

  const consulta =
    membro.papel === "admin"
      ? supabase.from("cidade").select("slug, nome, fuso_horario")
      : supabase
          .from("cidade")
          .select("slug, nome, fuso_horario, membro_cidade!inner(email)")
          .eq("membro_cidade.email", email);
  const { data: cidades, error: erroCidades } = await consulta.order("nome").order("slug");
  if (erroCidades) throw erroCidades;

  return {
    email,
    papel: membro.papel,
    cidades: cidades.map((cidade) => ({ slug: cidade.slug, nome: cidade.nome, fusoHorario: cidade.fuso_horario })),
  };
}

export type MembroConvidado = { email: string; papel: Papel; cidades: { slug: string; nome: string }[] };

export async function listarMembros({ supabase }: { supabase: SupabaseClient }): Promise<MembroConvidado[]> {
  const { data, error } = await supabase
    .from("membro")
    .select("email, papel, membro_cidade(cidade(slug, nome))")
    .order("email");
  if (error) throw error;
  return (data as unknown as LinhaDoMembro[]).map((membro) => ({
    email: membro.email,
    papel: membro.papel,
    cidades: membro.membro_cidade
      .map(({ cidade }) => cidade)
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
  }));
}

type LinhaDoMembro = {
  email: string;
  papel: Papel;
  membro_cidade: { cidade: { slug: string; nome: string } }[];
};
