import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Relogio } from "@/lib/relogio";
import type { ArmazemDeImagens, Imagem } from "./imagens";

export const classificacoesIndicativas = ["L", "10", "12", "14", "16", "18"] as const;
export const recursosDeAcessibilidade = ["Libras", "Audiodescrição", "Legendas", "Sessão relaxada"] as const;

const horario = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine((valor) => !Number.isNaN(Date.parse(`${valor}:00Z`)) && new Date(`${valor}:00Z`).toISOString().startsWith(valor), {
    error: "AAAA-MM-DDTHH:MM válido no horário da Cidade",
  });

/** Saída esperada do extrator. null quer dizer "não informado" no post. */
export const esquemaDaExtracao = z.object({
  rascunhos: z.array(
    z.object({
      titulo: z.string(),
      descricao: z.string(),
      formato: z.string().nullable(),
      categorias: z.array(z.string()),
      local: z.string().nullable(),
      sessoes: z.array(z.object({ inicio: horario, fim: horario.nullable() })),
      classificacaoIndicativa: z.enum(classificacoesIndicativas).nullable(),
      espacoKids: z.boolean().nullable(),
      acessibilidade: z.array(z.enum(recursosDeAcessibilidade)).nullable(),
      redes: z.array(z.string()).nullable(),
    }),
  ),
});

export type EntradaDaExtracao = {
  imagem: Imagem;
  legenda: string;
  hoje: string;
  fusoHorario: string;
  formatos: string[];
  categorias: string[];
};

export interface ExtratorDeRascunhos {
  extrair(entrada: EntradaDaExtracao): Promise<unknown>;
}

export class ExtracaoInvalida extends Error {
  constructor(motivo: string) {
    super(`A extração veio fora do formato esperado: ${motivo}`);
  }
}

export async function extrairRascunhos({
  supabase,
  armazem,
  extrator,
  relogio,
  postId,
}: {
  supabase: SupabaseClient;
  armazem: ArmazemDeImagens;
  extrator: ExtratorDeRascunhos;
  relogio: Relogio;
  postId: number;
}): Promise<{ rascunhos: number }> {
  const { data: post, error } = await supabase
    .from("post_coletado")
    .select("id, cidade_id, legenda, imagem, status, cidade(fuso_horario)")
    .eq("id", postId)
    .single()
    .overrideTypes<LinhaDoPost, { merge: false }>();
  if (error) throw error;
  if (post.status !== "pendente" || !post.imagem) throw new Error(`O Post ${postId} já foi extraído.`);

  const [formatos, categorias] = await Promise.all([nomes(supabase, "formato"), nomes(supabase, "categoria")]);
  const fusoHorario = post.cidade.fuso_horario;
  const saida = await extrator.extrair({
    imagem: await armazem.lerDoPost(post.imagem),
    legenda: post.legenda ?? "",
    hoje: relogio.agora().toLocaleDateString("sv-SE", { timeZone: fusoHorario }),
    fusoHorario,
    formatos,
    categorias,
  });
  const extracao = esquemaDaExtracao.safeParse(saida);
  if (!extracao.success) throw new ExtracaoInvalida(z.prettifyError(extracao.error));
  const { rascunhos } = extracao.data;

  // Só uma extração concorrente do mesmo Post consegue tirá-lo de pendente.
  const assumir = async (mudanca: Record<string, unknown>) => {
    const { data, error: erroStatus } = await supabase
      .from("post_coletado")
      .update(mudanca)
      .eq("id", post.id)
      .eq("status", "pendente")
      .select("id");
    if (erroStatus) throw erroStatus;
    if (data.length === 0) throw new Error(`O Post ${postId} já foi extraído.`);
  };

  if (rascunhos.length === 0) {
    await assumir({ status: "descartado", link: null, legenda: null, imagem: null });
    await armazem.apagarDoPost(post.imagem);
    return { rascunhos: 0 };
  }

  const { data: salvos, error: erroRascunhos } = await supabase.from("rascunho").insert(
    rascunhos.map((rascunho) => ({
      post_id: post.id,
      cidade_id: post.cidade_id,
      titulo: rascunho.titulo,
      descricao: rascunho.descricao,
      formato: rascunho.formato && formatos.includes(rascunho.formato) ? rascunho.formato : null,
      categorias: rascunho.categorias.filter((categoria) => categorias.includes(categoria)),
      local_texto: rascunho.local,
      sessoes: rascunho.sessoes,
      classificacao_indicativa: rascunho.classificacaoIndicativa,
      espaco_kids: rascunho.espacoKids,
      acessibilidade: rascunho.acessibilidade,
      redes: rascunho.redes,
    })),
  ).select("id");
  if (erroRascunhos) throw erroRascunhos;
  try {
    await assumir({ status: "processado" });
  } catch (erro) {
    await supabase.from("rascunho").delete().in("id", salvos.map((salvo) => salvo.id));
    throw erro;
  }
  return { rascunhos: rascunhos.length };
}

type LinhaDoPost = {
  id: number;
  cidade_id: number;
  legenda: string | null;
  imagem: string | null;
  status: "pendente" | "processado" | "descartado";
  cidade: { fuso_horario: string };
};

async function nomes(supabase: SupabaseClient, tabela: "formato" | "categoria"): Promise<string[]> {
  const { data, error } = await supabase.from(tabela).select("nome").order("nome");
  if (error) throw error;
  return data.map((linha) => linha.nome);
}
