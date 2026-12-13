import type { BuscaDeLocais, LocalEncontrado } from "@/casos-de-uso/buscar-locais";

export function buscaDeLocaisFalsa(locais: LocalEncontrado[]): BuscaDeLocais {
  return {
    buscar: async (texto) =>
      locais.filter((local) => local.nome.toLowerCase().includes(texto.toLowerCase())),
  };
}
