import { describe, expect, it } from "vitest";
import { criarCidade, criarEvento } from "@/testes/agenda-de-teste";
import { armazemFalso, flyerDeTeste } from "@/testes/armazem-falso";
import { extratorFalso, rascunhoExtraido } from "@/testes/extrator-falso";
import { membroQueEntrou } from "@/testes/membro-de-teste";
import { relogioFalso } from "@/testes/relogio-falso";
import { supabaseDeTeste } from "@/testes/supabase-de-teste";
import { consultarEvento } from "./consultar-evento";
import { SemPermissao } from "./criar-evento";
import { buscarEventosPorTitulo, juntarSessoes, sugerirDuplicatas } from "./eventos-parecidos";
import { extrairRascunhos } from "./extrair-rascunhos";
import { registrarPostPorLink } from "./registrar-post";
import {
  aprovarComoAtualizacao,
  aprovarComoDuplicata,
  listarPosts,
  listarRevisao,
  RascunhoNaoEncontrado,
} from "./revisao";

const admin = supabaseDeTeste();
const relogio = relogioFalso("2026-12-13T15:00:00Z");

async function prepararCurador() {
  const cidade = await criarCidade(admin);
  const { supabase } = await membroQueEntrou(admin, { cidades: [cidade] });
  return { cidade, supabase, armazem: armazemFalso() };
}
type Curador = Awaited<ReturnType<typeof prepararCurador>>;

async function rascunhosDoPost({ cidade, supabase, armazem }: Curador, campos: Record<string, unknown>[], perfil = "agendanatal") {
  const link = `https://www.instagram.com/p/C${crypto.randomUUID().slice(0, 10)}/`;
  const post = await registrarPostPorLink({
    supabase,
    armazem,
    dados: { cidade: cidade.slug, link, perfil, legenda: "legenda", imagem: flyerDeTeste },
  });
  if (!("id" in post)) throw new Error("deveria registrar");
  const extrator = extratorFalso({ rascunhos: campos.map(rascunhoExtraido) });
  await extrairRascunhos({ supabase, armazem, extrator, relogio, postId: post.id });
  const fila = await listarRevisao({ supabase, cidade: cidade.slug });
  return { link, ids: fila.slice(-campos.length).map(({ id }) => id) };
}

async function rascunhoDe(curador: Curador, campos: Record<string, unknown> = {}, perfil?: string) {
  const { link, ids } = await rascunhosDoPost(curador, [campos], perfil);
  return { link, id: ids[0] };
}

// 20h de 20/12 em Fortaleza.
const NO_DIA = "2026-12-20T23:00:00Z";

describe("sugestão de duplicatas", () => {
  const sugeridos = async (curador: Curador, rascunhoId: number) =>
    (await sugerirDuplicatas({ supabase: curador.supabase, rascunhoId })).map(({ titulo }) => titulo);

  it("sugere só Eventos da Cidade com Sessão no mesmo dia, mesmo Local e título parecido", async () => {
    const curador = await prepararCurador();
    const { cidade } = curador;
    const local = "Largo da Rua Chile, Ribeira";
    await criarEvento(admin, { cidade, titulo: "FORRO da Ribeira", sessoes: [{ inicio: "2026-12-20T12:00:00Z", local }] });
    await criarEvento(admin, { cidade, titulo: "Noite de Jazz", sessoes: [{ inicio: NO_DIA, local }] });
    await criarEvento(admin, {
      cidade,
      titulo: "Forró na Ribeira em outro Local",
      sessoes: [{ inicio: NO_DIA, local: "Teatro Riachuelo" }],
    });
    await criarEvento(admin, {
      cidade,
      titulo: "Forró na Ribeira em outro dia",
      sessoes: [{ inicio: "2026-12-21T23:00:00Z", local }],
    });
    await criarEvento(admin, {
      cidade: await criarCidade(admin),
      titulo: "Forró na Ribeira em outra Cidade",
      sessoes: [{ inicio: NO_DIA, local }],
    });
    const { id } = await rascunhoDe(curador);

    expect(await sugerirDuplicatas({ supabase: curador.supabase, rascunhoId: id })).toEqual([
      {
        id: expect.any(Number),
        titulo: "FORRO da Ribeira",
        status: "confirmado",
        sessao: { inicio: new Date("2026-12-20T12:00:00Z"), local },
      },
    ]);
  });

  it("compara o dia no fuso da Cidade", async () => {
    const curador = await prepararCurador();
    const local = "Largo da Rua Chile";
    // 22h de 20/12 em Fortaleza já é 21/12 em UTC; 22h de 19/12 já é 20/12.
    await criarEvento(admin, { cidade: curador.cidade, titulo: "Forró tarde", sessoes: [{ inicio: "2026-12-21T01:00:00Z", local }] });
    await criarEvento(admin, { cidade: curador.cidade, titulo: "Forró véspera", sessoes: [{ inicio: "2026-12-20T01:00:00Z", local }] });
    const { id } = await rascunhoDe(curador);

    expect(await sugeridos(curador, id)).toEqual(["Forró tarde"]);
  });

  it("aceita Local próximo de um Local já cadastrado com o nome do Rascunho", async () => {
    const curador = await prepararCurador();
    const { cidade } = curador;
    const em = (nome: string, latitude: number) => ({ nome, municipio: "Natal", latitude, longitude: -35.2 });
    await criarEvento(admin, {
      cidade,
      titulo: "Outra coisa",
      sessoes: [{ inicio: "2026-12-01T23:00:00Z", local: em("Largo da Rua Chile", -5.775) }],
    });
    await criarEvento(admin, { cidade, titulo: "Forró perto", sessoes: [{ inicio: NO_DIA, local: em("Galpão 29", -5.776) }] });
    await criarEvento(admin, { cidade, titulo: "Forró longe", sessoes: [{ inicio: NO_DIA, local: em("Arena", -5.83) }] });
    const { id } = await rascunhoDe(curador);

    expect(await sugeridos(curador, id)).toEqual(["Forró perto"]);
  });

  it("não elimina pelo Local quando o Rascunho não informa um, e nada sugere sem Sessão", async () => {
    const curador = await prepararCurador();
    await criarEvento(admin, { cidade: curador.cidade, titulo: "Forró na Ribeira", sessoes: [{ inicio: NO_DIA, local: "Qualquer" }] });
    const { id: semLocal } = await rascunhoDe(curador, { local: null });
    expect(await sugeridos(curador, semLocal)).toEqual(["Forró na Ribeira"]);

    const { id: semData } = await rascunhoDe(curador, { sessoes: [] });
    expect(await sugeridos(curador, semData)).toEqual([]);
  });

  it("acha pelo título um Evento que mudou de dia", async () => {
    const curador = await prepararCurador();
    const { cidade, supabase } = curador;
    await criarEvento(admin, { cidade, titulo: "Forró 100% Potiguar", sessoes: [{ inicio: "2026-12-28T23:00:00Z", local: "Beco" }] });
    await criarEvento(admin, { cidade, titulo: "Forró 1000 Potiguar", sessoes: [{ inicio: NO_DIA, local: "Beco" }] });

    const achados = await buscarEventosPorTitulo({ supabase, cidade: cidade.slug, texto: "forró 100%" });
    expect(achados.map(({ titulo, sessao }) => [titulo, sessao?.local])).toEqual([["Forró 100% Potiguar", "Beco"]]);
    expect(await buscarEventosPorTitulo({ supabase, cidade: cidade.slug, texto: " " })).toEqual([]);
  });
});

describe("aprovar como duplicata", () => {
  it("soma a fonte ao crédito do Evento, sem mudar o resto nem criar outro", async () => {
    const curador = await prepararCurador();
    const { cidade, supabase, armazem } = curador;
    const { id: eventoId } = await criarEvento(admin, { cidade, titulo: "Forró original", sessoes: [{ inicio: NO_DIA }] });
    const antes = await consultarEvento({ supabase: admin, cidade: cidade.slug, id: eventoId });
    const primeiro = await rascunhoDe(curador, {}, "agendanatal");
    const segundo = await rascunhoDe(curador, {}, "ribeiracultural");

    await aprovarComoDuplicata({ supabase, armazem, id: primeiro.id, eventoId });
    await aprovarComoDuplicata({ supabase, armazem, id: segundo.id, eventoId });

    expect(await consultarEvento({ supabase: admin, cidade: cidade.slug, id: eventoId })).toEqual({
      ...antes,
      fontes: [
        { perfil: "agendanatal", link: primeiro.link },
        { perfil: "ribeiracultural", link: segundo.link },
      ],
    });
    const { count } = await admin.from("evento").select("id", { count: "exact", head: true }).eq("cidade_id", cidade.id);
    expect(count).toBe(1);
    expect(await listarRevisao({ supabase, cidade: cidade.slug })).toEqual([]);
    expect((await listarPosts({ supabase, cidade: cidade.slug })).map(({ status }) => status)).toEqual(["processado", "processado"]);
    expect(armazem.guardados()).toBe(0);
    expect(armazem.publicados).toEqual([]);
  });

  it("credita uma vez só quando dois Rascunhos do mesmo Post falam do mesmo Evento", async () => {
    const curador = await prepararCurador();
    const { cidade, supabase, armazem } = curador;
    const { id: eventoId } = await criarEvento(admin, { cidade, titulo: "Forró", sessoes: [{ inicio: NO_DIA }] });
    const { ids } = await rascunhosDoPost(curador, [{ titulo: "A" }, { titulo: "B" }]);

    for (const id of ids) await aprovarComoDuplicata({ supabase, armazem, id, eventoId });

    const evento = await consultarEvento({ supabase: admin, cidade: cidade.slug, id: eventoId });
    expect(evento?.fontes).toHaveLength(1);
  });

  it("recusa Evento de outra Cidade e Rascunho já revisado", async () => {
    const curador = await prepararCurador();
    const { cidade, supabase, armazem } = curador;
    const sessoes = [{ inicio: NO_DIA }];
    const daqui = await criarEvento(admin, { cidade, titulo: "Daqui", sessoes });
    const alheio = await criarEvento(admin, { cidade: await criarCidade(admin), titulo: "Alheio", sessoes });
    const { id } = await rascunhoDe(curador);

    await expect(aprovarComoDuplicata({ supabase, armazem, id, eventoId: alheio.id })).rejects.toThrow(SemPermissao);
    expect(await listarRevisao({ supabase, cidade: cidade.slug })).toHaveLength(1);
    expect(armazem.guardados()).toBe(1);

    await aprovarComoDuplicata({ supabase, armazem, id, eventoId: daqui.id });
    await expect(aprovarComoDuplicata({ supabase, armazem, id, eventoId: daqui.id })).rejects.toThrow(RascunhoNaoEncontrado);
  });
});

describe("aprovar como Atualização", () => {
  async function eventoPublicado(curador: Curador) {
    const { id } = await criarEvento(admin, {
      cidade: curador.cidade,
      titulo: "Forró original",
      descricao: "Descrição original",
      sessoes: [
        { inicio: "2026-12-19T23:00:00Z", local: "Beco da Lama" },
        { inicio: NO_DIA, local: "Largo da Rua Chile" },
      ],
    });
    const consultar = async () => (await consultarEvento({ supabase: admin, cidade: curador.cidade.slug, id }))!;
    return { eventoId: id, consultar, antes: await consultar() };
  }

  it("cancela o Evento sem tocar no resto, e credita o Post", async () => {
    const curador = await prepararCurador();
    const { eventoId, consultar, antes } = await eventoPublicado(curador);
    const { id, link } = await rascunhoDe(curador);

    await aprovarComoAtualizacao({ ...curador, cidade: curador.cidade.slug, id, eventoId, mudancas: { status: "cancelado" } });

    expect(await consultar()).toEqual({ ...antes, status: "cancelado", fontes: [{ perfil: "agendanatal", link }] });
    expect(await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug })).toEqual([]);
    expect(curador.armazem.publicados).toEqual([]);
    expect(curador.armazem.guardados()).toBe(0);
  });

  it("troca as Sessões mantendo o registro e o Local das que continuam", async () => {
    const curador = await prepararCurador();
    const { eventoId, consultar } = await eventoPublicado(curador);
    const idDaPrimeira = async () =>
      (await admin.from("sessao").select("id").eq("evento_id", eventoId).order("inicio").limit(1).single()).data!.id;
    const original = await idDaPrimeira();
    const { id } = await rascunhoDe(curador);

    await aprovarComoAtualizacao({
      ...curador,
      cidade: curador.cidade.slug,
      id,
      eventoId,
      mudancas: { sessoes: [{ inicio: "2026-12-19T20:00", fim: "2026-12-19T23:00" }, { inicio: "2026-12-20T21:30" }] },
    });

    expect((await consultar()).sessoes).toEqual([
      {
        inicio: new Date("2026-12-19T23:00:00Z"),
        fim: new Date("2026-12-20T02:00:00Z"),
        local: expect.objectContaining({ nome: "Beco da Lama" }),
      },
      {
        inicio: new Date("2026-12-21T00:30:00Z"),
        fim: null,
        local: expect.objectContaining({ nome: "Largo da Rua Chile" }),
      },
    ]);
    expect(await idDaPrimeira()).toBe(original);
  });

  it("aplica todos os campos, com o flyer novo e null como não informado", async () => {
    const curador = await prepararCurador();
    const { eventoId, consultar } = await eventoPublicado(curador);
    await admin.from("evento").update({ espaco_kids: true }).eq("id", eventoId);
    const { id } = await rascunhoDe(curador);

    await aprovarComoAtualizacao({
      ...curador,
      cidade: curador.cidade.slug,
      id,
      eventoId,
      mudancas: {
        titulo: "Forró novo",
        descricao: "",
        formato: "Festa",
        categorias: ["Dança", "Gastronomia"],
        local: { tipo: "texto", texto: "Casa da Ribeira" },
        classificacaoIndicativa: "14",
        espacoKids: null,
        acessibilidade: ["Libras"],
        redes: ["@forro"],
        flyer: true,
      },
    });

    expect(await consultar()).toMatchObject({
      titulo: "Forró novo",
      descricao: "",
      status: "confirmado",
      imagemUrl: `https://flyers.exemplo/${curador.armazem.publicados[0]}`,
      formato: "Festa",
      categorias: ["Dança", "Gastronomia"],
      sessoes: [{ local: { nome: "Casa da Ribeira" } }, { local: { nome: "Casa da Ribeira" } }],
      classificacaoIndicativa: "14",
      espacoKids: null,
      acessibilidade: ["Libras"],
      redes: ["@forro"],
    });
  });

  it("não deixa o Curador atualizar Evento de outra Cidade", async () => {
    const curador = await prepararCurador();
    const { eventoId, consultar, antes } = await eventoPublicado(await prepararCurador());
    const { id } = await rascunhoDe(curador);

    await expect(
      aprovarComoAtualizacao({ ...curador, cidade: curador.cidade.slug, id, eventoId, mudancas: { titulo: "Invadido" } }),
    ).rejects.toThrow(SemPermissao);
    expect(await consultar()).toEqual(antes);
    expect(await listarRevisao({ supabase: curador.supabase, cidade: curador.cidade.slug })).toHaveLength(1);
  });

  it("propõe as Sessões do Rascunho no lugar das do mesmo dia, sem perder as de outros dias", () => {
    expect(
      juntarSessoes(
        [
          { inicio: new Date("2026-12-19T23:00:00Z"), fim: new Date("2026-12-20T02:00:00Z") },
          { inicio: new Date(NO_DIA), fim: null },
        ],
        [{ inicio: "2026-12-20T21:30", fim: null }],
        "America/Fortaleza",
      ),
    ).toEqual([
      { inicio: "2026-12-19T20:00", fim: "2026-12-19T23:00" },
      { inicio: "2026-12-20T21:30", fim: null },
    ]);
  });
});
