import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

type CidadeDeTeste = { id: number; slug: string };

export async function criarCidade(supabase: SupabaseClient): Promise<CidadeDeTeste> {
  const slug = `cidade-${randomUUID()}`;
  const { data, error } = await supabase
    .from("cidade")
    .insert({ slug, nome: "Cidade de teste", fuso_horario: "America/Fortaleza" })
    .select("id, slug")
    .single();
  if (error) throw error;
  return data;
}

type SessaoDeTeste = {
  inicio: string;
  fim?: string;
  local?: { nome: string; municipio: string; endereco?: string; latitude?: number; longitude?: number } | string;
};

export async function criarEvento(
  supabase: SupabaseClient,
  {
    cidade,
    titulo,
    descricao = "",
    imagemUrl = null,
    formato = "Show",
    categorias = ["Música"],
    status = "confirmado",
    sessoes,
  }: {
    cidade: CidadeDeTeste;
    titulo: string;
    descricao?: string;
    imagemUrl?: string | null;
    formato?: string;
    categorias?: string[];
    status?: "confirmado" | "adiado" | "cancelado";
    sessoes: SessaoDeTeste[];
  },
): Promise<{ id: number }> {
  const { data: formatoSalvo, error: erroFormato } = await supabase
    .from("formato")
    .select("id")
    .eq("nome", formato)
    .single();
  if (erroFormato) throw erroFormato;

  const { data: evento, error: erroEvento } = await supabase
    .from("evento")
    .insert({
      cidade_id: cidade.id,
      formato_id: formatoSalvo.id,
      titulo,
      descricao,
      imagem_url: imagemUrl,
      status,
    })
    .select("id")
    .single();
  if (erroEvento) throw erroEvento;

  const { data: categoriasSalvas, error: erroCategorias } = await supabase
    .from("categoria")
    .select("id")
    .in("nome", categorias);
  if (erroCategorias) throw erroCategorias;
  const { error: erroEventoCategoria } = await supabase
    .from("evento_categoria")
    .insert(categoriasSalvas.map((categoria) => ({ evento_id: evento.id, categoria_id: categoria.id })));
  if (erroEventoCategoria) throw erroEventoCategoria;

  for (const sessao of sessoes) {
    let localId: number | null = null;
    if (typeof sessao.local === "object") {
      const { data: local, error } = await supabase
        .from("local")
        .insert({
          cidade_id: cidade.id,
          nome: sessao.local.nome,
          municipio: sessao.local.municipio,
          endereco: sessao.local.endereco ?? null,
          latitude: sessao.local.latitude ?? null,
          longitude: sessao.local.longitude ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;
      localId = local.id;
    }
    const { error } = await supabase.from("sessao").insert({
      evento_id: evento.id,
      inicio: sessao.inicio,
      fim: sessao.fim ?? null,
      local_id: localId,
      local_texto: typeof sessao.local === "string" ? sessao.local : localId ? null : "Local a definir",
    });
    if (error) throw error;
  }

  return evento;
}
