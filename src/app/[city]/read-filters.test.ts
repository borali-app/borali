import { describe, expect, it } from "vitest";
import { readFilters } from "./read-filters";

const options = { categories: ["Dança", "Música"], regions: ["Zona Leste"] };

describe("readFilters", () => {
  it("reads every filter from the URL", () => {
    expect(
      readFilters(
        {
          quando: "fim-de-semana",
          categoria: ["musica", "danca"],
          regiao: "zona-leste",
          preco: "gratuito",
          classificacao: "l",
          "espaco-kids": "sim",
          acessibilidade: ["libras", "banheiro-acessivel"],
        },
        options,
      ),
    ).toEqual({
      when: "weekend",
      categories: ["Dança", "Música"],
      regions: ["Zona Leste"],
      isFree: true,
      ageRating: "L",
      kidsArea: true,
      accessibility: ["Libras", "Banheiro acessível"],
    });
  });

  it("prefers the specific day", () => {
    expect(readFilters({ quando: "hoje", data: "2026-12-20" }, options).when).toBe("2026-12-20");
  });

  it("ignores what it does not recognize", () => {
    const filters = readFilters(
      { quando: "ontem", data: "2026-02-30", categoria: "nada", preco: "caro", classificacao: "99" },
      options,
    );

    expect(Object.values(filters).every((value) => value === undefined)).toBe(true);
  });
});
