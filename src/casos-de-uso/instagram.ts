import type { Imagem } from "./imagens";

/** Post como o Business Discovery devolve. Sem imagem quando é vídeo ou a Meta omite a mídia. */
export type PostDoInstagram = { codigo: string; legenda: string; imagemUrl: string | null; publicadoEm: string };

export interface ClienteDoInstagram {
  postsRecentes(usuario: string): Promise<PostDoInstagram[]>;
  baixarImagem(url: string): Promise<Imagem>;
}

/** O perfil não pode ser consultado: não existe, não é Business/Creator ou tem restrição. */
export class PerfilIndisponivel extends Error {}

export function normalizarPerfil(texto: string): string | null {
  const perfil = texto.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9._]+$/.test(perfil) ? perfil : null;
}
