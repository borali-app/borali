export type Imagem = { bytes: Uint8Array; tipo: string };

/** Flyers dos Posts (privados até a Revisão) e dos Eventos (públicos). */
export interface ArmazemDeImagens {
  guardarDoPost(nome: string, imagem: Imagem): Promise<string>;
  lerDoPost(caminho: string): Promise<Imagem>;
  enderecoDoPost(caminho: string): Promise<string>;
  apagarDoPost(caminho: string): Promise<void>;
  publicarFlyer(caminho: string): Promise<string>;
}

// A Vercel recusa requisições acima de 4,5 MB.
export const LIMITE_DO_FLYER = 4 * 1024 * 1024;
