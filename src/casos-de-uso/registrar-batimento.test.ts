import { describe, expect, it } from "vitest";
import { supabaseDeTeste } from "@/testes/supabase-de-teste";
import { relogioFalso } from "@/testes/relogio-falso";
import { registrarBatimento } from "./registrar-batimento";

describe("registrarBatimento", () => {
  it("grava o batimento no banco com o horário do relógio", async () => {
    const batimento = await registrarBatimento({
      supabase: supabaseDeTeste(),
      relogio: relogioFalso("2026-12-01T11:00:00Z"),
    });

    expect(batimento.registradoEm).toEqual(new Date("2026-12-01T11:00:00Z"));
  });
});
