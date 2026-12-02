import { describe, expect, it } from "vitest";
import { criarCidade, criarEvento } from "@/testes/agenda-de-teste";
import { relogioFalso } from "@/testes/relogio-falso";
import { supabaseDeTeste } from "@/testes/supabase-de-teste";
import { consultarAgenda } from "./consultar-agenda";

const supabase = supabaseDeTeste();
const agora = relogioFalso("2026-12-10T12:00:00Z");

describe("consultarAgenda", () => {
  it("lista as próximas Sessões da Cidade em ordem cronológica", async () => {
    const cidade = await criarCidade(supabase);
    await criarEvento(supabase, {
      cidade,
      titulo: "Feira de artesanato",
      formato: "Feira",
      categorias: ["Artesanato", "Gastronomia"],
      sessoes: [
        { inicio: "2026-12-13T12:00:00Z", local: { nome: "Praça André de Albuquerque", municipio: "Natal" } },
        { inicio: "2026-12-11T12:00:00Z", local: { nome: "Praça André de Albuquerque", municipio: "Natal" } },
      ],
    });
    await criarEvento(supabase, {
      cidade,
      titulo: "Show no Beco da Lama",
      status: "adiado",
      sessoes: [{ inicio: "2026-12-12T23:00:00Z", fim: "2026-12-13T02:00:00Z", local: "Beco da Lama" }],
    });

    const agenda = await consultarAgenda({ supabase, relogio: agora, cidade: cidade.slug });

    expect(agenda?.sessoes.map((sessao) => [sessao.evento.titulo, sessao.inicio])).toEqual([
      ["Feira de artesanato", new Date("2026-12-11T12:00:00Z")],
      ["Show no Beco da Lama", new Date("2026-12-12T23:00:00Z")],
      ["Feira de artesanato", new Date("2026-12-13T12:00:00Z")],
    ]);
    expect(agenda?.sessoes[0]).toMatchObject({
      local: { nome: "Praça André de Albuquerque", municipio: "Natal" },
      evento: { status: "confirmado", formato: "Feira", categorias: ["Artesanato", "Gastronomia"] },
    });
    expect(agenda?.sessoes[1]).toMatchObject({
      fim: new Date("2026-12-13T02:00:00Z"),
      local: { nome: "Beco da Lama", municipio: null },
      evento: { status: "adiado", formato: "Show", categorias: ["Música"] },
    });
  });

  it("deixa de fora Eventos encerrados e Sessões que já passaram", async () => {
    const cidade = await criarCidade(supabase);
    await criarEvento(supabase, {
      cidade,
      titulo: "Sarau de ontem",
      sessoes: [{ inicio: "2026-12-09T22:00:00Z", local: "Casa da Ribeira" }],
    });
    await criarEvento(supabase, {
      cidade,
      titulo: "Exposição em cartaz",
      formato: "Exposição",
      sessoes: [
        { inicio: "2026-12-01T12:00:00Z", fim: "2026-12-01T20:00:00Z", local: "Pinacoteca" },
        { inicio: "2026-12-10T11:00:00Z", fim: "2026-12-10T20:00:00Z", local: "Pinacoteca" },
        { inicio: "2026-12-11T11:00:00Z", fim: "2026-12-11T20:00:00Z", local: "Pinacoteca" },
      ],
    });
    await criarEvento(supabase, {
      cidade,
      titulo: "Show que começou há pouco",
      sessoes: [{ inicio: "2026-12-10T11:30:00Z", local: "Beco da Lama" }],
    });

    const agenda = await consultarAgenda({ supabase, relogio: agora, cidade: cidade.slug });

    expect(agenda?.sessoes.map((sessao) => [sessao.evento.titulo, sessao.inicio])).toEqual([
      ["Exposição em cartaz", new Date("2026-12-10T11:00:00Z")],
      ["Exposição em cartaz", new Date("2026-12-11T11:00:00Z")],
    ]);
  });

  it("mostra só os Eventos da Cidade pedida", async () => {
    const cidade = await criarCidade(supabase);
    const outraCidade = await criarCidade(supabase);
    await criarEvento(supabase, {
      cidade,
      titulo: "Teatro na cidade",
      sessoes: [{ inicio: "2026-12-11T22:00:00Z", local: "Teatro Alberto Maranhão" }],
    });
    await criarEvento(supabase, {
      cidade: outraCidade,
      titulo: "Teatro em outra cidade",
      sessoes: [{ inicio: "2026-12-11T22:00:00Z", local: "Outro teatro" }],
    });

    const agenda = await consultarAgenda({ supabase, relogio: agora, cidade: cidade.slug });

    expect(agenda?.cidade).toEqual({ slug: cidade.slug, nome: "Cidade de teste", fusoHorario: "America/Fortaleza" });
    expect(agenda?.sessoes.map((sessao) => sessao.evento.titulo)).toEqual(["Teatro na cidade"]);
  });

  it("não encontra Cidade inexistente", async () => {
    expect(await consultarAgenda({ supabase, relogio: agora, cidade: "atlantida" })).toBeNull();
  });

  it("começa com Natal cadastrada", async () => {
    const agenda = await consultarAgenda({ supabase, relogio: agora, cidade: "natal" });

    expect(agenda?.cidade).toEqual({ slug: "natal", nome: "Natal", fusoHorario: "America/Fortaleza" });
  });
});
