import { describe, expect, it } from "vitest";
import { buscaDeLocaisFalsa } from "@/testes/busca-de-locais-falsa";
import { criarCidade } from "@/testes/agenda-de-teste";
import { membroQueEntrou } from "@/testes/membro-de-teste";
import { supabaseDeTeste } from "@/testes/supabase-de-teste";
import { buscarLocais, type LocalEncontrado } from "./buscar-locais";
import { criarEvento } from "./criar-evento";

const admin = supabaseDeTeste();

const teatro: LocalEncontrado = {
  googlePlaceId: "places/teatro-alberto-maranhao",
  nome: "Teatro Alberto Maranhão",
  endereco: "Praça Augusto Severo, s/n, Ribeira, Natal - RN",
  municipio: "Natal",
  latitude: -5.7749,
  longitude: -35.2057,
};
const teatroDeParnamirim: LocalEncontrado = {
  googlePlaceId: "places/teatro-de-parnamirim",
  nome: "Teatro de Parnamirim",
  endereco: "Av. Brigadeiro Everaldo Breves, Parnamirim - RN",
  municipio: "Parnamirim",
  latitude: -5.9152,
  longitude: -35.2629,
};
const busca = buscaDeLocaisFalsa([teatro, teatroDeParnamirim]);

const evento = {
  titulo: "Espetáculo",
  formato: "Show",
  categorias: ["Teatro"],
  sessoes: [{ inicio: "2026-12-12T20:00" }],
};

describe("buscarLocais", () => {
  it("traz os resultados do mapa quando a Cidade ainda não tem o Local", async () => {
    const cidade = await criarCidade(admin);
    const curador = await membroQueEntrou(admin, { cidades: [cidade] });

    const resultado = await buscarLocais({ supabase: curador.supabase, busca, cidade: cidade.slug, texto: "teatro" });

    expect(resultado).toEqual({ salvos: [], encontrados: [teatro, teatroDeParnamirim] });
  });

  it("reaproveita o Local do mapa usado num Evento, guardando município, coordenadas e Região", async () => {
    const cidade = await criarCidade(admin);
    await admin.from("regiao").insert([
      { cidade_id: cidade.id, nome: "Zona Leste" },
      { cidade_id: cidade.id, nome: "Parnamirim" },
    ]);
    const curador = await membroQueEntrou(admin, { cidades: [cidade] });

    for (const titulo of ["Primeiro", "Segundo"]) {
      await criarEvento({
        supabase: curador.supabase,
        dados: { ...evento, titulo, cidade: cidade.slug, local: { tipo: "encontrado", local: teatro, regiao: "Zona Leste" } },
      });
    }

    const resultado = await buscarLocais({ supabase: curador.supabase, busca, cidade: cidade.slug, texto: "teatro" });

    expect(resultado.salvos).toEqual([
      {
        id: expect.any(Number),
        nome: "Teatro Alberto Maranhão",
        endereco: "Praça Augusto Severo, s/n, Ribeira, Natal - RN",
        municipio: "Natal",
        regiao: "Zona Leste",
        latitude: -5.7749,
        longitude: -35.2057,
      },
    ]);
    expect(resultado.encontrados).toEqual([teatroDeParnamirim]);
  });

  it("aceita um Local já salvo da Cidade para um novo Evento", async () => {
    const cidade = await criarCidade(admin);
    const curador = await membroQueEntrou(admin, { cidades: [cidade] });
    await criarEvento({
      supabase: curador.supabase,
      dados: { ...evento, cidade: cidade.slug, local: { tipo: "encontrado", local: teatroDeParnamirim, regiao: null } },
    });
    const [salvo] = (await buscarLocais({ supabase: curador.supabase, busca, cidade: cidade.slug, texto: "parnamirim" }))
      .salvos;

    await criarEvento({
      supabase: curador.supabase,
      dados: { ...evento, titulo: "Outro", cidade: cidade.slug, local: { tipo: "salvo", id: salvo.id } },
    });

    const { salvos } = await buscarLocais({ supabase: curador.supabase, busca, cidade: cidade.slug, texto: "parnamirim" });
    expect(salvos).toHaveLength(1);
  });

  it("não mostra Locais de Cidades que o Curador não cura", async () => {
    const cidade = await criarCidade(admin);
    const outra = await criarCidade(admin);
    const curadorDaOutra = await membroQueEntrou(admin, { cidades: [outra] });
    const curador = await membroQueEntrou(admin, { cidades: [cidade] });
    await criarEvento({
      supabase: curador.supabase,
      dados: { ...evento, cidade: cidade.slug, local: { tipo: "encontrado", local: teatro, regiao: null } },
    });

    const resultado = await buscarLocais({
      supabase: curadorDaOutra.supabase,
      busca,
      cidade: cidade.slug,
      texto: "teatro",
    });

    expect(resultado.salvos).toEqual([]);
  });
});
