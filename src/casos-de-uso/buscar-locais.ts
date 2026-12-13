import type { SupabaseClient } from "@supabase/supabase-js";

export type LocalEncontrado = {
  googlePlaceId: string;
  nome: string;
  endereco: string;
  municipio: string;
  latitude: number;
  longitude: number;
};

export interface BuscaDeLocais {
  buscar(texto: string, cidade: { nome: string }): Promise<LocalEncontrado[]>;
}

export type LocalSalvo = {
  id: number;
  nome: string;
  endereco: string | null;
  municipio: string;
  regiao: string | null;
  latitude: number | null;
  longitude: number | null;
};

type LinhaDoLocal = {
  id: number;
  nome: string;
  endereco: string | null;
  municipio: string;
  latitude: number | null;
  longitude: number | null;
  google_place_id: string | null;
  regiao: { nome: string } | null;
};

const colunas = "id, nome, endereco, municipio, latitude, longitude, google_place_id, regiao(nome), cidade!inner(slug)";

export async function buscarLocais({
  supabase,
  busca,
  cidade: slug,
  texto,
}: {
  supabase: SupabaseClient;
  busca: BuscaDeLocais;
  cidade: string;
  texto: string;
}): Promise<{ salvos: LocalSalvo[]; encontrados: LocalEncontrado[] }> {
  const { data: cidade, error } = await supabase.from("cidade").select("nome").eq("slug", slug).maybeSingle();
  if (error) throw error;
  if (!cidade) return { salvos: [], encontrados: [] };

  const termo = texto.trim().replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
  const [porNome, encontrados] = await Promise.all([
    supabase.from("local").select(colunas).eq("cidade.slug", slug).ilike("nome", `%${termo}%`).limit(10),
    busca.buscar(texto, cidade),
  ]);
  if (porNome.error) throw porNome.error;
  const porLugar = await supabase
    .from("local")
    .select(colunas)
    .eq("cidade.slug", slug)
    .in("google_place_id", encontrados.map((local) => local.googlePlaceId));
  if (porLugar.error) throw porLugar.error;

  const linhas = new Map<number, LinhaDoLocal>();
  for (const linha of [...porNome.data, ...porLugar.data] as unknown as LinhaDoLocal[]) linhas.set(linha.id, linha);
  const lugaresSalvos = new Set([...linhas.values()].map((linha) => linha.google_place_id));

  return {
    salvos: [...linhas.values()]
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      .map((linha) => ({
        id: linha.id,
        nome: linha.nome,
        endereco: linha.endereco,
        municipio: linha.municipio,
        regiao: linha.regiao?.nome ?? null,
        latitude: linha.latitude,
        longitude: linha.longitude,
      })),
    encontrados: encontrados.filter((local) => !lugaresSalvos.has(local.googlePlaceId)),
  };
}
