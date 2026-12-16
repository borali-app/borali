import { describe, expect, it } from "vitest";
import { criarCidade } from "@/testes/agenda-de-teste";
import { armazemFalso, flyerDeTeste } from "@/testes/armazem-falso";
import { extratorFalso, rascunhoExtraido } from "@/testes/extrator-falso";
import { membroQueEntrou } from "@/testes/membro-de-teste";
import { relogioFalso } from "@/testes/relogio-falso";
import { supabaseDeTeste } from "@/testes/supabase-de-teste";
import { consultarAgenda } from "./consultar-agenda";
import { consultarEvento } from "./consultar-evento";
import { SemPermissao } from "./criar-evento";
import { ExtracaoInvalida, extrairRascunhos } from "./extrair-rascunhos";
import { registrarPostPorLink } from "./registrar-post";
import {
  aprovarRascunho,
  consultarRascunho,
  listarPosts,
  listarRevisao,
  RascunhoNaoEncontrado,
  rejeitarRascunho,
} from "./revisao";

const admin = supabaseDeTeste();
const relogio = relogioFalso("2026-12-13T15:00:00Z");

async function prepararCurador() {
  const cidade = await criarCidade(admin);
  const curador = await membroQueEntrou(admin, { cidades: [cidade] });
  return { cidade, supabase: curador.supabase, armazem: armazemFalso() };
}

async function postExtraido(
  { cidade, supabase, armazem }: Awaited<ReturnType<typeof prepararCurador>>,
  rascunhos: unknown[],
  link = linkDePost(),
) {
  const post = await registrarPostPorLink({
    supabase,
    armazem,
    dados: { cidade: cidade.slug, link, perfil: "agendanatal", legenda: "legenda", imagem: flyerDeTeste },
  });
  if (!("id" in post)) throw new Error("deveria registrar");
  await extrairRascunhos({ supabase, armazem, extrator: extratorFalso({ rascunhos }), relogio, postId: post.id });
  return { link: link.split("?")[0] };
}

const dadosAprovados = (cidade: string) => ({
  cidade,
  titulo: "Forró na Ribeira com Dona Joana",
  descricao: "Trios pé de serra.",
  formato: "Show",
  categorias: ["Música", "Dança"],
  local: { tipo: "texto" as const, texto: "Largo da Rua Chile" },
  sessoes: [{ inicio: "2026-12-20T20:00" }],
  classificacaoIndicativa: "L" as const,
  espacoKids: null,
  acessibilidade: ["Libras" as const],
  redes: null,
});

function linkDePost() {
  return `https://www.instagram.com/p/C${crypto.randomUUID().slice(0, 10)}/?igsh=abc`;
}

describe("colar link de post", () => {
  it("registra o Post e extrai um Rascunho que entra na fila de Revisão ao lado do flyer e da legenda", async () => {
    const { cidade, supabase, armazem } = await prepararCurador();
    const link = linkDePost();
    const extrator = extratorFalso({ rascunhos: [rascunhoExtraido()] });

    const post = await registrarPostPorLink({
      supabase,
      armazem,
      dados: { cidade: cidade.slug, link, perfil: "@AgendaNatal", legenda: "Forró sábado!", imagem: flyerDeTeste },
    });
    if (!("id" in post)) throw new Error("deveria registrar");
    const { rascunhos } = await extrairRascunhos({ supabase, armazem, extrator, relogio, postId: post.id });

    expect(rascunhos).toBe(1);
    expect(extrator.entradas[0]).toMatchObject({
      imagem: flyerDeTeste,
      legenda: "Forró sábado!",
      hoje: "2026-12-13",
      formatos: expect.arrayContaining(["Show", "Sarau"]),
      categorias: expect.arrayContaining(["Música", "Teatro"]),
    });
    const fila = await listarRevisao({ supabase, cidade: cidade.slug });
    expect(fila).toEqual([
      { id: expect.any(Number), titulo: "Forró na Ribeira", primeiraSessao: "2026-12-20T20:00", perfil: "agendanatal" },
    ]);
    expect(await consultarRascunho({ supabase, armazem, id: fila[0].id })).toEqual({
      id: fila[0].id,
      cidade: cidade.slug,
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
      post: {
        perfil: "agendanatal",
        link: link.split("?")[0],
        legenda: "Forró sábado!",
        imagemUrl: expect.stringMatching(/^https:\/\/posts\.exemplo\//),
      },
    });
    expect(await listarPosts({ supabase, cidade: cidade.slug })).toEqual([
      expect.objectContaining({ perfil: "agendanatal", link: link.split("?")[0], status: "processado" }),
    ]);
  });

  it("gera vários Rascunhos de um Post, e a fila os ordena pela primeira Sessão", async () => {
    const curador = await prepararCurador();
    await postExtraido(curador, [
      rascunhoExtraido({ titulo: "Sarau", sessoes: [{ inicio: "2026-12-22T19:00", fim: null }] }),
      rascunhoExtraido({ titulo: "Sem data", sessoes: [] }),
      rascunhoExtraido({
        titulo: "Feira",
        sessoes: [
          { inicio: "2026-12-27T09:00", fim: null },
          { inicio: "2026-12-18T09:00", fim: "2026-12-18T17:00" },
        ],
      }),
    ]);

    const fila = await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug });
    expect(fila.map(({ titulo, primeiraSessao }) => [titulo, primeiraSessao])).toEqual([
      ["Feira", "2026-12-18T09:00"],
      ["Sarau", "2026-12-22T19:00"],
      ["Sem data", null],
    ]);
  });

  it("descarta o Post que não é Evento, guardando só os dados mínimos", async () => {
    const curador = await prepararCurador();
    await postExtraido(curador, []);

    expect(await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug })).toEqual([]);
    expect(await listarPosts({ supabase: curador.supabase, cidade: curador.cidade.slug })).toEqual([
      expect.objectContaining({ perfil: "agendanatal", link: null, status: "descartado" }),
    ]);
    expect(curador.armazem.guardados()).toBe(0);
  });

  it("não registra de novo um link já visto, mesmo com outros parâmetros na URL", async () => {
    const curador = await prepararCurador();
    const { link } = await postExtraido(curador, [rascunhoExtraido()]);

    const repetido = await registrarPostPorLink({
      supabase: curador.supabase,
      armazem: curador.armazem,
      dados: {
        cidade: curador.cidade.slug,
        link: link.replace("www.", "") + "?img_index=2",
        perfil: "agendanatal",
        legenda: "",
        imagem: flyerDeTeste,
      },
    });

    expect(repetido).toEqual({ jaRegistrado: true });
    expect(await listarPosts({ supabase: curador.supabase, cidade: curador.cidade.slug })).toHaveLength(1);
    expect(curador.armazem.guardados()).toBe(1);
  });

  it("deixa o Post pendente quando o extrator devolve algo fora do schema", async () => {
    const { cidade, supabase, armazem } = await prepararCurador();
    const post = await registrarPostPorLink({
      supabase,
      armazem,
      dados: { cidade: cidade.slug, link: linkDePost(), perfil: "agendanatal", legenda: "", imagem: flyerDeTeste },
    });
    if (!("id" in post)) throw new Error("deveria registrar");
    const extrator = extratorFalso({ rascunhos: [rascunhoExtraido({ sessoes: [{ inicio: "2026-12-20T25:00", fim: null }] })] });

    await expect(extrairRascunhos({ supabase, armazem, extrator, relogio, postId: post.id })).rejects.toThrow(
      ExtracaoInvalida,
    );
    expect(await listarPosts({ supabase, cidade: cidade.slug })).toEqual([expect.objectContaining({ status: "pendente" })]);
  });

  it("aprova o Rascunho corrigido como novo Evento, com o flyer copiado e o crédito ao perfil do post", async () => {
    const curador = await prepararCurador();
    const { link } = await postExtraido(curador, [rascunhoExtraido()]);
    const [rascunho] = await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug });

    const { id } = await aprovarRascunho({
      supabase: curador.supabase,
      armazem: curador.armazem,
      id: rascunho.id,
      dados: dadosAprovados(curador.cidade.slug),
    });

    expect(await consultarEvento({ supabase: admin, cidade: curador.cidade.slug, id })).toMatchObject({
      titulo: "Forró na Ribeira com Dona Joana",
      imagemUrl: `https://flyers.exemplo/${curador.armazem.publicados[0]}`,
      categorias: ["Dança", "Música"],
      classificacaoIndicativa: "L",
      espacoKids: null,
      acessibilidade: ["Libras"],
      redes: null,
      fontes: [{ perfil: "agendanatal", link }],
    });
    const agenda = await consultarAgenda({ supabase: admin, relogio, cidade: curador.cidade.slug });
    expect(agenda?.sessoes.map((sessao) => sessao.evento.id)).toEqual([id]);
    expect(await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug })).toEqual([]);
    expect(await listarPosts({ supabase: curador.supabase, cidade: curador.cidade.slug })).toEqual([
      expect.objectContaining({ link, status: "processado" }),
    ]);
    expect(curador.armazem.guardados()).toBe(0);
  });

  it("guarda o flyer do Post até a Revisão do último Rascunho dele", async () => {
    const curador = await prepararCurador();
    await postExtraido(curador, [rascunhoExtraido({ titulo: "A" }), rascunhoExtraido({ titulo: "B" })]);
    const [primeiro, segundo] = await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug });

    await aprovarRascunho({
      supabase: curador.supabase,
      armazem: curador.armazem,
      id: primeiro.id,
      dados: dadosAprovados(curador.cidade.slug),
    });
    expect(curador.armazem.guardados()).toBe(1);

    await aprovarRascunho({
      supabase: curador.supabase,
      armazem: curador.armazem,
      id: segundo.id,
      dados: dadosAprovados(curador.cidade.slug),
    });
    expect(curador.armazem.guardados()).toBe(0);
    expect(curador.armazem.publicados).toHaveLength(2);
  });

  it("rejeitar apaga o Rascunho e deixa o Post descartado com dados mínimos", async () => {
    const curador = await prepararCurador();
    await postExtraido(curador, [rascunhoExtraido()]);
    const [rascunho] = await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug });

    await rejeitarRascunho({ supabase: curador.supabase, armazem: curador.armazem, id: rascunho.id });

    expect(await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug })).toEqual([]);
    expect(await listarPosts({ supabase: curador.supabase, cidade: curador.cidade.slug })).toEqual([
      expect.objectContaining({ perfil: "agendanatal", link: null, status: "descartado" }),
    ]);
    expect(curador.armazem.guardados()).toBe(0);
  });

  it("mantém o Post processado quando outro Rascunho dele já virou Evento", async () => {
    const curador = await prepararCurador();
    const { link } = await postExtraido(curador, [rascunhoExtraido({ titulo: "A" }), rascunhoExtraido({ titulo: "B" })]);
    const [primeiro, segundo] = await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug });

    await aprovarRascunho({
      supabase: curador.supabase,
      armazem: curador.armazem,
      id: primeiro.id,
      dados: dadosAprovados(curador.cidade.slug),
    });
    await rejeitarRascunho({ supabase: curador.supabase, armazem: curador.armazem, id: segundo.id });

    expect(await listarPosts({ supabase: curador.supabase, cidade: curador.cidade.slug })).toEqual([
      expect.objectContaining({ link, status: "processado" }),
    ]);
    expect(curador.armazem.guardados()).toBe(0);
  });

  it("não deixa o Curador de outra Cidade ver, aprovar, rejeitar nem registrar Posts", async () => {
    const curador = await prepararCurador();
    await postExtraido(curador, [rascunhoExtraido()]);
    const [rascunho] = await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug });
    const outro = await membroQueEntrou(admin, { cidades: [await criarCidade(admin)] });
    const armazem = armazemFalso();

    expect(await listarRevisao({ supabase: outro.supabase, cidade: curador.cidade.slug })).toEqual([]);
    expect(await consultarRascunho({ supabase: outro.supabase, armazem, id: rascunho.id })).toBeNull();
    await expect(
      aprovarRascunho({ supabase: outro.supabase, armazem, id: rascunho.id, dados: dadosAprovados(curador.cidade.slug) }),
    ).rejects.toThrow(RascunhoNaoEncontrado);
    await expect(rejeitarRascunho({ supabase: outro.supabase, armazem, id: rascunho.id })).rejects.toThrow(
      RascunhoNaoEncontrado,
    );
    await expect(
      registrarPostPorLink({
        supabase: outro.supabase,
        armazem,
        dados: { cidade: curador.cidade.slug, link: linkDePost(), perfil: "x", legenda: "", imagem: flyerDeTeste },
      }),
    ).rejects.toThrow(SemPermissao);
    expect(await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug })).toHaveLength(1);
  });

  it("não deixa o Post apontar para o flyer de outro Post nem ligar Rascunho e Evento a Post de outra Cidade", async () => {
    const curador = await prepararCurador();
    await postExtraido(curador, [rascunhoExtraido()]);
    const [{ id: postId }] = await listarPosts({ supabase: curador.supabase, cidade: curador.cidade.slug });
    const outro = await prepararCurador();
    await postExtraido(outro, [rascunhoExtraido()]);
    const [rascunhoDoOutro] = await listarRevisao({ supabase: outro.supabase, cidade: outro.cidade.slug });
    const { data: postDoOutro } = await admin
      .from("rascunho")
      .select("post_id, post_coletado(imagem)")
      .eq("id", rascunhoDoOutro.id)
      .single()
      .overrideTypes<{ post_id: number; post_coletado: { imagem: string } }, { merge: false }>();

    const desvio = await curador.supabase
      .from("post_coletado")
      .update({ imagem: postDoOutro!.post_coletado.imagem })
      .eq("id", postId);
    expect(desvio.error).not.toBeNull();
    const rascunhoAlheio = await curador.supabase
      .from("rascunho")
      .insert({ post_id: postDoOutro!.post_id, cidade_id: curador.cidade.id, titulo: "x" });
    expect(rascunhoAlheio.error).not.toBeNull();
  });
});
