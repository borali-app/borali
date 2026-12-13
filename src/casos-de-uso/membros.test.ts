import { describe, expect, it } from "vitest";
import { criarCidade } from "@/testes/agenda-de-teste";
import { emailDeTeste, entrarComo, membroQueEntrou, supabaseAnonimo } from "@/testes/membro-de-teste";
import { supabaseDeTeste } from "@/testes/supabase-de-teste";
import { SemPermissao } from "./criar-evento";
import { convidarMembro, consultarMembro, listarMembros } from "./membros";

const admin = supabaseDeTeste();

describe("membros", () => {
  it("o Admin convida um Curador para Cidades, e o Curador entra vendo só elas", async () => {
    const natal = await criarCidade(admin);
    await criarCidade(admin);
    const pessoaAdmin = await membroQueEntrou(admin, { papel: "admin" });
    const email = emailDeTeste();

    await convidarMembro({
      supabase: pessoaAdmin.supabase,
      convite: { email: email.toUpperCase(), papel: "curador", cidades: [natal.slug] },
    });

    const curador = await entrarComo(email);
    expect(await consultarMembro({ supabase: curador })).toEqual({
      email,
      papel: "curador",
      cidades: [{ slug: natal.slug, nome: "Cidade de teste", fusoHorario: "America/Fortaleza" }],
    });
  });

  it("o Admin vê quem foi convidado e para quais Cidades", async () => {
    const cidade = await criarCidade(admin);
    const pessoaAdmin = await membroQueEntrou(admin, { papel: "admin" });
    const email = emailDeTeste();
    await convidarMembro({ supabase: pessoaAdmin.supabase, convite: { email, papel: "curador", cidades: [cidade.slug] } });

    const membros = await listarMembros({ supabase: pessoaAdmin.supabase });

    expect(membros).toContainEqual({ email, papel: "curador", cidades: [{ slug: cidade.slug, nome: "Cidade de teste" }] });
    expect(membros).toContainEqual({ email: pessoaAdmin.email, papel: "admin", cidades: [] });
  });

  it("o Curador não vê os outros convites", async () => {
    const cidade = await criarCidade(admin);
    await membroQueEntrou(admin, { cidades: [cidade] });
    const curador = await membroQueEntrou(admin, { cidades: [cidade] });

    const membros = await listarMembros({ supabase: curador.supabase });

    expect(membros.map((membro) => membro.email)).toEqual([curador.email]);
  });

  it("o Admin vê todas as Cidades", async () => {
    const cidade = await criarCidade(admin);
    const pessoaAdmin = await membroQueEntrou(admin, { papel: "admin" });

    const membro = await consultarMembro({ supabase: pessoaAdmin.supabase });

    expect(membro?.papel).toBe("admin");
    expect(membro?.cidades.map((c) => c.slug)).toContain(cidade.slug);
  });

  it("o Curador não convida ninguém", async () => {
    const cidade = await criarCidade(admin);
    const curador = await membroQueEntrou(admin, { cidades: [cidade] });

    await expect(
      convidarMembro({
        supabase: curador.supabase,
        convite: { email: emailDeTeste(), papel: "curador", cidades: [cidade.slug] },
      }),
    ).rejects.toThrow(SemPermissao);
  });

  it("o Admin muda as Cidades de quem já foi convidado", async () => {
    const natal = await criarCidade(admin);
    const mossoro = await criarCidade(admin);
    const pessoaAdmin = await membroQueEntrou(admin, { papel: "admin" });
    const curador = await membroQueEntrou(admin, { cidades: [natal] });

    await convidarMembro({
      supabase: pessoaAdmin.supabase,
      convite: { email: curador.email, papel: "curador", cidades: [mossoro.slug] },
    });

    const membro = await consultarMembro({ supabase: curador.supabase });
    expect(membro?.cidades.map((c) => c.slug)).toEqual([mossoro.slug]);
  });

  it("e-mail não convidado não consegue entrar", async () => {
    await expect(entrarComo(emailDeTeste())).rejects.toThrow("Este e-mail não foi convidado.");
  });

  it("quem não entrou não consulta permissões pela API", async () => {
    const anonimo = supabaseAnonimo();
    expect((await anonimo.rpc("eh_admin")).error).not.toBeNull();
    expect((await anonimo.rpc("pode_curar", { cidade: 1 })).error).not.toBeNull();
  });
});
