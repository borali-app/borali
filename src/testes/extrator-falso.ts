import type { EntradaDaExtracao, ExtratorDeRascunhos } from "@/casos-de-uso/extrair-rascunhos";

/** Devolve a saída combinada, como faria o LLM, e guarda o que recebeu. */
export function extratorFalso(saida: unknown): ExtratorDeRascunhos & { entradas: EntradaDaExtracao[] } {
  const entradas: EntradaDaExtracao[] = [];
  return {
    entradas,
    async extrair(entrada) {
      entradas.push(entrada);
      return saida;
    },
  };
}

export function rascunhoExtraido(campos: Record<string, unknown> = {}) {
  return {
    titulo: "Forró na Ribeira",
    descricao: "Trios pé de serra.",
    formato: "Show",
    categorias: ["Música"],
    local: "Largo da Rua Chile",
    sessoes: [{ inicio: "2026-12-20T20:00", fim: null }],
    classificacaoIndicativa: null,
    espacoKids: null,
    acessibilidade: null,
    redes: null,
    ...campos,
  };
}
