import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { SemPermissao } from "./criar-evento";
import type { ArmazemDeImagens, Imagem } from "./imagens";

export class PostInvalido extends Error {}

export type DadosDoPost = { cidade: string; link: string; perfil: string; legenda: string; imagem: Imagem };
export type PostRegistrado = { id: number } | { jaRegistrado: true };

const extensoes: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
// A Vercel recusa requisições acima de 4,5 MB.
const LIMITE_DO_FLYER = 4 * 1024 * 1024;
const RLS_RECUSOU = "42501";
const JA_EXISTE = "23505";

/** O código do post no link é o mesmo que a coleta automática acha no permalink. */
export function codigoDoPost(link: string): string | null {
  return /^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reels?)\/([\w-]+)/i.exec(link.trim())?.[1] ?? null;
}

export async function registrarPostPorLink({
  supabase,
  armazem,
  dados,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  dados: DadosDoPost;
}): Promise<PostRegistrado> {
  const codigo = codigoDoPost(dados.link);
  if (!codigo) throw new PostInvalido("Cole o link de um post do Instagram (instagram.com/p/…).");
  const perfil = dados.perfil.trim().replace(/^@/, "").toLowerCase();
  if (!/^[\w.]+$/.test(perfil)) throw new PostInvalido("Informe o @ do perfil que publicou o post.");
  const extensao = extensoes[dados.imagem.tipo];
  if (!extensao) throw new PostInvalido("O flyer precisa ser JPG, PNG ou WebP.");
  if (dados.imagem.bytes.byteLength > LIMITE_DO_FLYER) throw new PostInvalido("O flyer pode ter até 4 MB.");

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

  const caminho = await armazem.guardarDoPost(`${codigo}-${randomUUID()}.${extensao}`, dados.imagem);
  const { data: post, error } = await supabase
    .from("post_coletado")
    .insert({
      cidade_id: cidade.id,
      instagram_id: codigo,
      perfil,
      link: `https://www.instagram.com/p/${codigo}/`,
      legenda: dados.legenda.trim(),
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
