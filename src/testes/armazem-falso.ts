import type { ArmazemDeImagens, Imagem } from "@/casos-de-uso/imagens";

export function armazemFalso(): ArmazemDeImagens & { publicados: string[]; guardados(): number } {
  const posts = new Map<string, Imagem>();
  const publicados: string[] = [];
  const ler = (caminho: string) => {
    const imagem = posts.get(caminho);
    if (!imagem) throw new Error(`Imagem ${caminho} não existe`);
    return imagem;
  };
  return {
    publicados,
    guardados: () => posts.size,
    async guardarDoPost(nome, imagem) {
      posts.set(nome, imagem);
      return nome;
    },
    lerDoPost: async (caminho) => ler(caminho),
    enderecoDoPost: async (caminho) => (ler(caminho), `https://posts.exemplo/${caminho}`),
    async apagarDoPost(caminho) {
      posts.delete(caminho);
    },
    async publicarFlyer(caminho) {
      ler(caminho);
      publicados.push(caminho);
      return `https://flyers.exemplo/${caminho}`;
    },
  };
}

export const flyerDeTeste: Imagem = { bytes: new Uint8Array([1, 2, 3]), tipo: "image/png" };
