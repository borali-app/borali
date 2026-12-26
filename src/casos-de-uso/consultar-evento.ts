import type { SupabaseClient } from "@supabase/supabase-js";
import type { StatusDoEvento } from "./consultar-agenda";
import type { ClassificacaoIndicativa, RecursoDeAcessibilidade } from "./revisao";

export type Evento = {
  id: number;
  titulo: string;
  descricao: string;
  imagemUrl: string | null;
  status: StatusDoEvento;
  formato: string;
  categorias: string[];
  cidade: { slug: string; nome: string; fusoHorario: string };
  sessoes: {
    inicio: Date;
    fim: Date | null;
    local: { nome: string; municipio: string | null; endereco: string | null };
  }[];
  classificacaoIndicativa: ClassificacaoIndicativa | null;
  espacoKids: boolean | null;
  acessibilidade: RecursoDeAcessibilidade[] | null;
  redes: string[] | null;
  /** Perfis creditados, com o link do post de onde o Evento veio. */
  fontes: { perfil: string; link: string | null }[];
};

type LinhaDoEvento = {
  id: number;
  titulo: string;
  descricao: string;
  imagem_url: string | null;
  status: StatusDoEvento;
  cidade: { slug: string; nome: string; fuso_horario: string };
  formato: { nome: string };
  categoria: { nome: string }[];
  sessao: {
    inicio: string;
    fim: string | null;
    local_texto: string | null;
    local: { nome: string; municipio: string; endereco: string | null } | null;
  }[];
  classificacao_indicativa: ClassificacaoIndicativa | null;
  espaco_kids: boolean | null;
  acessibilidade: RecursoDeAcessibilidade[] | null;
  redes: string[] | null;
  evento_fonte: { post_coletado: { perfil: string; link: string | null } }[];
};

export async function consultarEvento({
  supabase,
  cidade,
  id,
}: {
  supabase: SupabaseClient;
  cidade: string;
  id: number;
}): Promise<Evento | null> {
  const { data, error } = await supabase
    .from("evento")
    .select(
      "id, titulo, descricao, imagem_url, status, cidade!inner(slug, nome, fuso_horario), formato(nome), categoria(nome), sessao(inicio, fim, local_texto, local(nome, municipio, endereco)), classificacao_indicativa, espaco_kids, acessibilidade, redes, evento_fonte(post_coletado(perfil, link))",
    )
    .eq("id", id)
    .eq("cidade.slug", cidade)
    .order("inicio", { referencedTable: "sessao" })
    .order("post_id", { referencedTable: "evento_fonte" })
    .maybeSingle()
    .overrideTypes<LinhaDoEvento, { merge: false }>();
  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    titulo: data.titulo,
    descricao: data.descricao,
    imagemUrl: data.imagem_url,
    status: data.status,
    formato: data.formato.nome,
    categorias: data.categoria.map((categoria) => categoria.nome).sort((a, b) => a.localeCompare(b, "pt-BR")),
    cidade: { slug: data.cidade.slug, nome: data.cidade.nome, fusoHorario: data.cidade.fuso_horario },
    sessoes: data.sessao.map((sessao) => ({
      inicio: new Date(sessao.inicio),
      fim: sessao.fim ? new Date(sessao.fim) : null,
      local: sessao.local ?? { nome: sessao.local_texto ?? "", municipio: null, endereco: null },
    })),
    classificacaoIndicativa: data.classificacao_indicativa,
    espacoKids: data.espaco_kids,
    acessibilidade: data.acessibilidade,
    redes: data.redes,
    fontes: data.evento_fonte.map(({ post_coletado }) => post_coletado),
  };
}
