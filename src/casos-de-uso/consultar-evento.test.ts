import { describe, expect, it } from "vitest";
import { criarCidade, criarEvento } from "@/testes/agenda-de-teste";
import { supabaseDeTeste } from "@/testes/supabase-de-teste";
import { consultarEvento } from "./consultar-evento";

const supabase = supabaseDeTeste();

describe("consultarEvento", () => {
  it("traz o Evento com todas as Sessões em ordem, inclusive as que já passaram", async () => {
    const cidade = await criarCidade(supabase);
    const { id } = await criarEvento(supabase, {
      cidade,
      titulo: "Festival de inverno",
      descricao: "Três noites de música.",
      imagemUrl: "https://exemplo.com/flyer.jpg",
      formato: "Festival",
      categorias: ["Música", "Dança"],
      status: "cancelado",
      sessoes: [
        {
          inicio: "2026-12-12T22:00:00Z",
          local: { nome: "Arena das Dunas", municipio: "Natal", endereco: "Av. Prudente de Morais, 5121" },
        },
        { inicio: "2026-11-12T22:00:00Z", fim: "2026-11-13T03:00:00Z", local: "Ribeira" },
      ],
    });

    const evento = await consultarEvento({ supabase, cidade: cidade.slug, id });

    expect(evento).toEqual({
      id,
      titulo: "Festival de inverno",
      descricao: "Três noites de música.",
      imagemUrl: "https://exemplo.com/flyer.jpg",
      status: "cancelado",
      formato: "Festival",
      categorias: ["Dança", "Música"],
      cidade: { slug: cidade.slug, nome: "Cidade de teste", fusoHorario: "America/Fortaleza" },
      sessoes: [
        {
          inicio: new Date("2026-11-12T22:00:00Z"),
          fim: new Date("2026-11-13T03:00:00Z"),
          local: { nome: "Ribeira", municipio: null, endereco: null },
        },
        {
          inicio: new Date("2026-12-12T22:00:00Z"),
          fim: null,
          local: { nome: "Arena das Dunas", municipio: "Natal", endereco: "Av. Prudente de Morais, 5121" },
        },
      ],
      classificacaoIndicativa: null,
      espacoKids: null,
      acessibilidade: null,
      redes: null,
      fontes: [],
    });
  });

  it("não encontra Evento de outra Cidade nem Evento inexistente", async () => {
    const cidade = await criarCidade(supabase);
    const outraCidade = await criarCidade(supabase);
    const { id } = await criarEvento(supabase, {
      cidade: outraCidade,
      titulo: "Evento de outra cidade",
      sessoes: [{ inicio: "2026-12-12T22:00:00Z", local: "Algum lugar" }],
    });

    expect(await consultarEvento({ supabase, cidade: cidade.slug, id })).toBeNull();
    expect(await consultarEvento({ supabase, cidade: outraCidade.slug, id: 0 })).toBeNull();
  });
});
