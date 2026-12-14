import type { Imagem } from "@/casos-de-uso/imagens";
import { PerfilIndisponivel, type ClienteDoInstagram, type PostDoInstagram } from "@/casos-de-uso/instagram";
import { codigoDoPost } from "@/casos-de-uso/registrar-post";

const VERSAO = "v24.0";
const POSTS_POR_CONSULTA = 50;
// Usuário não encontrado ou sem conta Business/Creator, na resposta do Business Discovery.
const PERFIL_NAO_ENCONTRADO = new Set([100, 110]);

type Midia = {
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_url?: string;
  permalink: string;
  timestamp: string;
  children?: { data: { media_type: string; media_url?: string }[] };
};

/**
 * Business Discovery da Instagram Graph API (ADR 0001), consultado pela conta Business do Borali.
 * Sem token ou ID configurados, devolve null e o Curador anexa o flyer.
 */
export function instagramMeta(
  token = process.env.INSTAGRAM_ACCESS_TOKEN,
  contaId = process.env.INSTAGRAM_BUSINESS_ID,
): ClienteDoInstagram | null {
  if (!token || !contaId) return null;
  return {
    async postsRecentes(usuario) {
      const campos = `business_discovery.username(${usuario}){media.limit(${POSTS_POR_CONSULTA}){caption,media_type,media_url,permalink,timestamp,children{media_type,media_url}}}`;
      const url = `https://graph.facebook.com/${VERSAO}/${contaId}?${new URLSearchParams({ fields: campos, access_token: token })}`;
      const resposta = await fetch(url);
      const corpo = (await resposta.json()) as {
        business_discovery?: { media?: { data: Midia[] } };
        error?: { message: string; code: number };
      };
      if (corpo.error) {
        if (PERFIL_NAO_ENCONTRADO.has(corpo.error.code)) {
          throw new PerfilIndisponivel(`@${usuario} não foi encontrado como perfil Business ou Creator.`);
        }
        throw new Error(`Instagram respondeu ${resposta.status}: ${corpo.error.message}`);
      }
      return (corpo.business_discovery?.media?.data ?? []).flatMap((midia): PostDoInstagram[] => {
        const codigo = codigoDoPost(midia.permalink);
        if (!codigo) return [];
        return [{ codigo, legenda: midia.caption ?? "", imagemUrl: imagemDa(midia), publicadoEm: midia.timestamp }];
      });
    },
    async baixarImagem(url): Promise<Imagem> {
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`Não foi possível baixar a imagem do post (${resposta.status}).`);
      return {
        bytes: new Uint8Array(await resposta.arrayBuffer()),
        tipo: resposta.headers.get("content-type")?.split(";")[0] ?? "",
      };
    },
  };
}

/** Vídeo fica de fora; no carrossel, vale a primeira imagem. */
function imagemDa(midia: Midia): string | null {
  if (midia.media_type === "IMAGE") return midia.media_url ?? null;
  if (midia.media_type === "CAROUSEL_ALBUM") {
    return midia.children?.data.find((filho) => filho.media_type === "IMAGE")?.media_url ?? null;
  }
  return null;
}
