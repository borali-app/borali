import { PerfilIndisponivel, type ClienteDoInstagram, type PostDoInstagram } from "@/casos-de-uso/instagram";
import type { Imagem } from "@/casos-de-uso/imagens";

/** Perfis Business com posts combinados; perfil ausente responde como quem não é Business. */
export function instagramFalso(
  perfis: Record<string, PostDoInstagram[]>,
  imagens: Record<string, Imagem> = {},
): ClienteDoInstagram & { consultas: string[] } {
  const consultas: string[] = [];
  return {
    consultas,
    async postsRecentes(usuario) {
      consultas.push(usuario);
      const posts = perfis[usuario];
      if (!posts) throw new PerfilIndisponivel(`@${usuario} não é um perfil Business ou Creator.`);
      return posts;
    },
    async baixarImagem(url) {
      return imagens[url] ?? { bytes: new TextEncoder().encode(url), tipo: "image/jpeg" };
    },
  };
}

export function postDoInstagram(campos: Partial<PostDoInstagram> = {}): PostDoInstagram {
  const codigo = campos.codigo ?? `C${crypto.randomUUID().slice(0, 10)}`;
  return {
    codigo,
    legenda: "Forró sábado na Ribeira!",
    imagemUrl: `https://cdn.instagram.exemplo/${codigo}.jpg`,
    publicadoEm: "2026-12-13T12:00:00Z",
    ...campos,
  };
}
