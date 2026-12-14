import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { SemPermissao } from "./criar-evento";
import { LIMITE_DO_FLYER, type ArmazemDeImagens, type Imagem } from "./imagens";
import { normalizarPerfil, PerfilIndisponivel, type ClienteDoInstagram } from "./instagram";

export class PostInvalido extends Error {}

/** Sem imagem, o flyer e a legenda vêm do Instagram, se o perfil for Business/Creator. */
export type DadosDoPost = { cidade: string; link: string; perfil: string; legenda?: string; imagem?: Imagem };
export type PostRegistrado = { id: number } | { jaRegistrado: true };

const extensoes: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const RLS_RECUSOU = "42501";
const JA_EXISTE = "23505";

/** O código do post no link é o mesmo que a coleta automática acha no permalink. */
export function codigoDoPost(link: string): string | null {
  return /^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reels?)\/([\w-]+)/i.exec(link.trim())?.[1] ?? null;
}

export async function registrarPostPorLink({
  supabase,
  armazem,
  instagram,
  dados,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  instagram?: ClienteDoInstagram;
  dados: DadosDoPost;
}): Promise<PostRegistrado> {
  const codigo = codigoDoPost(dados.link);
  if (!codigo) throw new PostInvalido("Cole o link de um post do Instagram (instagram.com/p/…).");
  const perfil = normalizarPerfil(dados.perfil);
  if (!perfil) throw new PostInvalido("Informe o @ do perfil que publicou o post.");
  if (dados.imagem) validarFlyer(dados.imagem);
  if (!dados.imagem && !instagram) throw new PostInvalido("Anexe o flyer do post.");

  const { data: cidade, error: erroCidade } = await supabase
    .from("cidade")
    .select("id")
    .eq("slug", dados.cidade)
    .maybeSingle();
  if (erroCidade) throw erroCidade;
  if (!cidade) throw new PostInvalido("Cidade não encontrada.");

  const { data: existente, error: erroExistente } = await supabase
    .from("post_coletado")
    .select("id")
    .eq("instagram_id", codigo)
    .maybeSingle();
  if (erroExistente) throw erroExistente;
  if (existente) return { jaRegistrado: true };

  const { imagem, legenda } = dados.imagem
    ? { imagem: dados.imagem, legenda: dados.legenda ?? "" }
    : await buscarNoInstagram(instagram!, perfil, codigo);
  const caminho = await armazem.guardarDoPost(`${codigo}-${randomUUID()}.${validarFlyer(imagem)}`, imagem);
  const { data: post, error } = await supabase
    .from("post_coletado")
    .insert({
      cidade_id: cidade.id,
      instagram_id: codigo,
      perfil,
      link: `https://www.instagram.com/p/${codigo}/`,
      legenda: legenda.trim(),
      imagem: caminho,
    })
    .select("id")
    .single();
  if (error) {
    await armazem.apagarDoPost(caminho);
    // Post de outra Cidade não aparece na consulta acima, mas a chave única barra a duplicata.
    if (error.code === JA_EXISTE) return { jaRegistrado: true };
    throw error.code === RLS_RECUSOU ? new SemPermissao() : error;
  }
  return { id: post.id };
}

function validarFlyer(imagem: Imagem): string {
  const extensao = extensoes[imagem.tipo];
  if (!extensao) throw new PostInvalido("O flyer precisa ser JPG, PNG ou WebP.");
  if (imagem.bytes.byteLength > LIMITE_DO_FLYER) throw new PostInvalido("O flyer pode ter até 4 MB.");
  return extensao;
}

async function buscarNoInstagram(
  instagram: ClienteDoInstagram,
  perfil: string,
  codigo: string,
): Promise<{ imagem: Imagem; legenda: string }> {
  let recentes;
  try {
    recentes = await instagram.postsRecentes(perfil);
  } catch (erro) {
    if (!(erro instanceof PerfilIndisponivel)) throw erro;
    throw new PostInvalido(`${erro.message} Anexe o flyer e cole a legenda.`);
  }
  const post = recentes.find((recente) => recente.codigo === codigo);
  if (!post?.imagemUrl) {
    throw new PostInvalido(`Não achei a imagem desse post entre os recentes de @${perfil}. Anexe o flyer e cole a legenda.`);
  }
  return { imagem: await instagram.baixarImagem(post.imagemUrl), legenda: post.legenda };
}
