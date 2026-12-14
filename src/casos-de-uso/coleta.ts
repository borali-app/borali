import type { SupabaseClient } from "@supabase/supabase-js";
import type { Relogio } from "@/lib/relogio";
import { extrairRascunhos, type ExtratorDeRascunhos } from "./extrair-rascunhos";
import type { ArmazemDeImagens } from "./imagens";
import type { ClienteDoInstagram } from "./instagram";
import { PostInvalido, registrarPostPorLink } from "./registrar-post";

/** Posts mais antigos que isso não entram na primeira coleta de um perfil novo. */
const JANELA_DA_COLETA_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Registra os Posts novos dos Perfis-fonte autorizados da Cidade (ADR 0001).
 * Roda com a chave secreta, pelo cron; a falha de um perfil fica registrada nele e não para os outros.
 */
export async function coletarPosts({
  supabase,
  armazem,
  instagram,
  relogio,
  cidade,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  instagram: ClienteDoInstagram;
  relogio: Relogio;
  cidade: string;
}): Promise<{ novos: number; falhas: number }> {
  const { data: perfis, error } = await supabase
    .from("perfil_fonte")
    .select("id, usuario, cidade!inner(slug)")
    .eq("cidade.slug", cidade)
    .eq("estado", "autorizado")
    .order("id");
  if (error) throw error;

  let novos = 0;
  let falhas = 0;
  for (const perfil of perfis) {
    const agora = relogio.agora();
    try {
      novos += await coletarPerfil({ supabase, armazem, instagram, cidade, usuario: perfil.usuario, agora });
      await atualizarPerfil(supabase, perfil.id, { coletado_em: agora.toISOString(), falha: null, falhou_em: null });
    } catch (erro) {
      falhas++;
      console.error(`Coleta de @${perfil.usuario} falhou`, erro);
      const falha = erro instanceof Error ? erro.message.slice(0, 300) : "Erro desconhecido.";
      await atualizarPerfil(supabase, perfil.id, { falha, falhou_em: agora.toISOString() });
    }
  }
  return { novos, falhas };
}

async function coletarPerfil({
  supabase,
  armazem,
  instagram,
  cidade,
  usuario,
  agora,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  instagram: ClienteDoInstagram;
  cidade: string;
  usuario: string;
  agora: Date;
}): Promise<number> {
  const desde = agora.getTime() - JANELA_DA_COLETA_MS;
  const recentes = (await instagram.postsRecentes(usuario)).filter(
    (post) => post.imagemUrl && Date.parse(post.publicadoEm) >= desde,
  );
  if (recentes.length === 0) return 0;

  const { data: vistos, error } = await supabase
    .from("post_coletado")
    .select("instagram_id")
    .in("instagram_id", recentes.map((post) => post.codigo));
  if (error) throw error;
  const jaVistos = new Set(vistos.map((visto) => visto.instagram_id));

  let novos = 0;
  for (const post of recentes.filter((recente) => !jaVistos.has(recente.codigo))) {
    try {
      const registrado = await registrarPostPorLink({
        supabase,
        armazem,
        dados: {
          cidade,
          link: `https://www.instagram.com/p/${post.codigo}/`,
          perfil: usuario,
          legenda: post.legenda,
          imagem: await instagram.baixarImagem(post.imagemUrl!),
        },
      });
      if ("id" in registrado) novos++;
    } catch (erro) {
      // Imagem em formato ou tamanho não aceito: o Curador ainda pode colar o link com o flyer.
      if (!(erro instanceof PostInvalido)) throw erro;
      console.warn(`Post ${post.codigo} de @${usuario} ignorado: ${erro.message}`);
    }
  }
  return novos;
}

async function atualizarPerfil(supabase: SupabaseClient, id: number, mudanca: Record<string, unknown>) {
  const { error } = await supabase.from("perfil_fonte").update(mudanca).eq("id", id);
  if (error) throw error;
}

/** Extrai os Posts pendentes da Cidade, dos mais antigos aos mais novos, até o prazo. O resto fica para a próxima. */
export async function extrairPendentes({
  supabase,
  armazem,
  extrator,
  relogio,
  cidade,
  ate,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  extrator: ExtratorDeRascunhos;
  relogio: Relogio;
  cidade: string;
  ate: Date;
}): Promise<{ extraidos: number; falhas: number }> {
  const { data: pendentes, error } = await supabase
    .from("post_coletado")
    .select("id, cidade!inner(slug)")
    .eq("cidade.slug", cidade)
    .eq("status", "pendente")
    .not("imagem", "is", null)
    .order("id");
  if (error) throw error;

  let extraidos = 0;
  let falhas = 0;
  for (const { id } of pendentes) {
    if (relogio.agora() >= ate) break;
    try {
      await extrairRascunhos({ supabase, armazem, extrator, relogio, postId: id });
      extraidos++;
    } catch (erro) {
      falhas++;
      console.error(`Extração do Post ${id} falhou`, erro);
    }
  }
  return { extraidos, falhas };
}
