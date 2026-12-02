import { describe, expect, it } from "vitest";
import { criarCidade } from "@/testes/agenda-de-teste";
import { membroQueEntrou } from "@/testes/membro-de-teste";
import { relogioFalso } from "@/testes/relogio-falso";
import { supabaseDeTeste } from "@/testes/supabase-de-teste";
import { consultarAgenda } from "./consultar-agenda";
import { criarEvento, SemPermissao } from "./criar-evento";

const admin = supabaseDeTeste();
const agora = relogioFalso("2026-12-10T12:00:00Z");

describe("criarEvento", () => {
  it("publica na agenda da Cidade o Evento criado pelo Curador, com horários no fuso da Cidade", async () => {
    const cidade = await criarCidade(admin);
    const curador = await membroQueEntrou(admin, { cidades: [cidade] });

    const { id } = await criarEvento({
      supabase: curador.supabase,
      dados: {
        cidade: cidade.slug,
        titulo: "Forró na Ribeira",
        descricao: "Trios pé de serra.",
        formato: "Show",
        categorias: ["Música", "Dança"],
        local: { tipo: "texto", texto: "Largo da Rua Chile" },
        sessoes: [{ inicio: "2026-12-12T20:00", fim: "2026-12-12T23:30" }, { inicio: "2026-12-13T20:00" }],
      },
    });

    const agenda = await consultarAgenda({ supabase: admin, relogio: agora, cidade: cidade.slug });
    expect(agenda?.sessoes).toEqual([
      {
        inicio: new Date("2026-12-12T23:00:00Z"),
        fim: new Date("2026-12-13T02:30:00Z"),
        local: { nome: "Largo da Rua Chile", municipio: null },
        evento: { id, titulo: "Forró na Ribeira", status: "confirmado", formato: "Show", categorias: ["Dança", "Música"] },
      },
      {
        inicio: new Date("2026-12-13T23:00:00Z"),
        fim: null,
        local: { nome: "Largo da Rua Chile", municipio: null },
        evento: { id, titulo: "Forró na Ribeira", status: "confirmado", formato: "Show", categorias: ["Dança", "Música"] },
      },
    ]);
  });

  it("recusa o Curador de outra Cidade, sem deixar nada na agenda", async () => {
    const cidade = await criarCidade(admin);
    const outra = await criarCidade(admin);
    const curador = await membroQueEntrou(admin, { cidades: [outra] });

    await expect(
      criarEvento({ supabase: curador.supabase, dados: { ...dadosMinimos, cidade: cidade.slug } }),
    ).rejects.toThrow(SemPermissao);

    const agenda = await consultarAgenda({ supabase: admin, relogio: agora, cidade: cidade.slug });
    expect(agenda?.sessoes).toEqual([]);
  });

  it("deixa o Admin criar Evento em qualquer Cidade", async () => {
    const cidade = await criarCidade(admin);
    const pessoa = await membroQueEntrou(admin, { papel: "admin" });

    await criarEvento({ supabase: pessoa.supabase, dados: { ...dadosMinimos, cidade: cidade.slug } });

    const agenda = await consultarAgenda({ supabase: admin, relogio: agora, cidade: cidade.slug });
    expect(agenda?.sessoes.map((sessao) => sessao.evento.titulo)).toEqual(["Sarau"]);
  });
});

const dadosMinimos = {
  titulo: "Sarau",
  formato: "Sarau",
  categorias: ["Literatura"],
  local: { tipo: "texto" as const, texto: "Beco da Lama" },
  sessoes: [{ inicio: "2026-12-12T19:00" }],
};
