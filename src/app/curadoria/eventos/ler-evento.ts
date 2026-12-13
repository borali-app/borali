import type { DadosDoEvento, LocalDoEvento } from "@/casos-de-uso/criar-evento";
import { classificacoesIndicativas, recursosDeAcessibilidade } from "@/casos-de-uso/extrair-rascunhos";
import type { ClassificacaoIndicativa, RecursoDeAcessibilidade } from "@/casos-de-uso/revisao";

/** Lê e valida o formulário de Evento (criação manual e Revisão de Rascunho). */
export function lerEvento(formulario: FormData): { dados: DadosDoEvento } | { erro: string } {
  const texto = (campo: string) => String(formulario.get(campo) ?? "").trim();
  const titulo = texto("titulo");
  const formato = texto("formato");
  const categorias = formulario.getAll("categoria").map(String);
  const local = JSON.parse(texto("local") || "null") as LocalDoEvento | null;
  const inicios = formulario.getAll("inicio").map(String);
  const fins = formulario.getAll("fim").map(String);
  const sessoes = inicios
    .map((inicio, indice) => ({ inicio, fim: fins[indice] || undefined }))
    .filter((sessao) => sessao.inicio);

  if (!titulo) return { erro: "Informe o título." };
  if (!formato) return { erro: "Escolha o Formato." };
  if (categorias.length === 0) return { erro: "Escolha ao menos uma Categoria." };
  if (!local || (local.tipo === "texto" && !local.texto.trim())) return { erro: "Informe o Local." };
  if (sessoes.length === 0) return { erro: "Informe ao menos uma Sessão." };
  if (sessoes.some((sessao) => sessao.fim && sessao.fim <= sessao.inicio)) {
    return { erro: "O fim de cada Sessão precisa ser depois do início." };
  }

  const classificacao = texto("classificacao");
  const espacoKids = texto("espaco-kids");
  const acessibilidade = formulario
    .getAll("acessibilidade")
    .map(String)
    .filter((recurso): recurso is RecursoDeAcessibilidade =>
      (recursosDeAcessibilidade as readonly string[]).includes(recurso),
    );
  const redes = texto("redes")
    .split("\n")
    .map((rede) => rede.trim())
    .filter(Boolean);

  return {
    dados: {
      cidade: texto("cidade"),
      titulo,
      descricao: texto("descricao"),
      imagemUrl: texto("imagem") || null,
      formato,
      categorias,
      local,
      sessoes,
      classificacaoIndicativa: (classificacoesIndicativas as readonly string[]).includes(classificacao)
        ? (classificacao as ClassificacaoIndicativa)
        : null,
      espacoKids: espacoKids === "sim" ? true : espacoKids === "nao" ? false : null,
      acessibilidade: acessibilidade.length > 0 ? acessibilidade : null,
      redes: redes.length > 0 ? redes : null,
    },
  };
}
