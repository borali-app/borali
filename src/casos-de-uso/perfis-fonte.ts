import type { SupabaseClient } from "@supabase/supabase-js";
import { SemPermissao } from "./criar-evento";
import { normalizarPerfil } from "./instagram";

export class PerfilInvalido extends Error {}

export type EstadoDoPerfil = "autorizado" | "recusou" | "pausado";
export type PerfilFonte = {
  id: number;
  usuario: string;
  estado: EstadoDoPerfil;
  coletadoEm: string | null;
  falha: string | null;
  falhouEm: string | null;
};

const RLS_RECUSOU = "42501";
const JA_EXISTE = "23505";

export async function cadastrarPerfilFonte({
  supabase,
  cidade,
  usuario,
  estado,
}: {
  supabase: SupabaseClient;
  cidade: string;
  usuario: string;
  estado: "autorizado" | "recusou";
}): Promise<{ id: number }> {
  const perfil = normalizarPerfil(usuario);
  if (!perfil) throw new PerfilInvalido("Informe o @ do perfil.");
  const { data: linha, error: erroCidade } = await supabase.from("cidade").select("id").eq("slug", cidade).maybeSingle();
  if (erroCidade) throw erroCidade;
  if (!linha) throw new PerfilInvalido("Cidade não encontrada.");

  const { data, error } = await supabase
    .from("perfil_fonte")
    .insert({ cidade_id: linha.id, usuario: perfil, estado })
    .select("id")
    .single();
  if (error?.code === JA_EXISTE) throw new PerfilInvalido(`@${perfil} já é Perfil-fonte desta Cidade.`);
  if (error) throw error.code === RLS_RECUSOU ? new SemPermissao() : error;
  return { id: data.id };
}

export async function mudarEstadoDoPerfil({
  supabase,
  id,
  estado,
}: {
  supabase: SupabaseClient;
  id: number;
  estado: EstadoDoPerfil;
}): Promise<void> {
  const { data, error } = await supabase.from("perfil_fonte").update({ estado }).eq("id", id).select("id");
  if (error) throw error;
  if (data.length === 0) throw new PerfilInvalido("Perfil-fonte não encontrado.");
}

export async function listarPerfisFonte({
  supabase,
  cidade,
}: {
  supabase: SupabaseClient;
  cidade: string;
}): Promise<PerfilFonte[]> {
  const { data, error } = await supabase
    .from("perfil_fonte")
    .select("id, usuario, estado, coletado_em, falha, falhou_em, cidade!inner(slug)")
    .eq("cidade.slug", cidade)
    .order("usuario");
  if (error) throw error;
  return data.map((linha) => ({
    id: linha.id,
    usuario: linha.usuario,
    estado: linha.estado,
    coletadoEm: linha.coletado_em,
    falha: linha.falha,
    falhouEm: linha.falhou_em,
  }));
}

/** Falhas da última coleta nas Cidades de quem consulta, para o painel. */
export async function perfisComFalha({
  supabase,
}: {
  supabase: SupabaseClient;
}): Promise<{ cidade: string; usuario: string; falha: string }[]> {
  const { data, error } = await supabase
    .from("perfil_fonte")
    .select("usuario, falha, cidade(slug)")
    .eq("estado", "autorizado")
    .not("falha", "is", null)
    .order("usuario")
    .overrideTypes<{ usuario: string; falha: string; cidade: { slug: string } }[], { merge: false }>();
  if (error) throw error;
  return data.map((linha) => ({ cidade: linha.cidade.slug, usuario: linha.usuario, falha: linha.falha }));
}
