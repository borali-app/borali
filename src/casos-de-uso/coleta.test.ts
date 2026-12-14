import { describe, expect, it } from "vitest";
import { criarCidade } from "@/testes/agenda-de-teste";
import { armazemFalso, flyerDeTeste } from "@/testes/armazem-falso";
import { extratorFalso, rascunhoExtraido } from "@/testes/extrator-falso";
import { instagramFalso, postDoInstagram } from "@/testes/instagram-falso";
import { membroQueEntrou } from "@/testes/membro-de-teste";
import { relogioFalso } from "@/testes/relogio-falso";
import { supabaseDeTeste } from "@/testes/supabase-de-teste";
import { coletarPosts, extrairPendentes } from "./coleta";
import { SemPermissao } from "./criar-evento";
import {
  cadastrarPerfilFonte,
  listarPerfisFonte,
  mudarEstadoDoPerfil,
  PerfilInvalido,
  perfisComFalha,
} from "./perfis-fonte";
import { PostInvalido, registrarPostPorLink } from "./registrar-post";
import { listarPosts, listarRevisao } from "./revisao";

const admin = supabaseDeTeste();
const relogio = relogioFalso("2026-12-14T09:00:00Z");

async function prepararCurador() {
  const cidade = await criarCidade(admin);
  const curador = await membroQueEntrou(admin, { cidades: [cidade] });
  return { cidade, supabase: curador.supabase };
}

const usuario = () => `perfil_${crypto.randomUUID().slice(0, 8)}`;

async function coletar(cidade: string, instagram: ReturnType<typeof instagramFalso>, armazem = armazemFalso()) {
  return coletarPosts({ supabase: admin, armazem, instagram, relogio, cidade });
}

describe("Perfis-fonte", () => {
  it("o Curador cadastra Perfis-fonte da sua Cidade, pausa e marca que recusaram, sem perder o histórico", async () => {
    const { cidade, supabase } = await prepararCurador();
    const agenda = usuario();
    const { id } = await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: `@${agenda.toUpperCase()}`, estado: "autorizado" });
    await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: "zz_recusou", estado: "recusou" });

    await mudarEstadoDoPerfil({ supabase, id, estado: "pausado" });

    expect(await listarPerfisFonte({ supabase, cidade: cidade.slug })).toEqual([
      expect.objectContaining({ id, usuario: agenda, estado: "pausado", coletadoEm: null, falha: null }),
      expect.objectContaining({ usuario: "zz_recusou", estado: "recusou" }),
    ]);
    await expect(
      cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: agenda, estado: "autorizado" }),
    ).rejects.toThrow(PerfilInvalido);
  });

  it("o Curador não grava dados da coleta nem o autor do cadastro", async () => {
    const { cidade, supabase } = await prepararCurador();
    const linha = { cidade_id: cidade.id, usuario: usuario(), estado: "autorizado" };

    for (const forjado of [{ falha: "inventada" }, { coletado_em: "2026-12-01T00:00:00Z" }, { registrado_por: "outra@exemplo.com" }]) {
      expect((await supabase.from("perfil_fonte").insert({ ...linha, ...forjado })).error).not.toBeNull();
    }
    const { data: perfil } = await supabase.from("perfil_fonte").insert(linha).select("id").single();
    expect((await supabase.from("perfil_fonte").update({ falha: "inventada" }).eq("id", perfil!.id)).error).not.toBeNull();
  });

  it("Curador de outra Cidade não vê nem cadastra Perfis-fonte", async () => {
    const { cidade, supabase } = await prepararCurador();
    const outro = await prepararCurador();
    const { id } = await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: usuario(), estado: "autorizado" });

    await expect(
      cadastrarPerfilFonte({ supabase: outro.supabase, cidade: cidade.slug, usuario: usuario(), estado: "autorizado" }),
    ).rejects.toThrow(SemPermissao);
    await expect(mudarEstadoDoPerfil({ supabase: outro.supabase, id, estado: "pausado" })).rejects.toThrow(PerfilInvalido);
    expect(await listarPerfisFonte({ supabase: outro.supabase, cidade: cidade.slug })).toEqual([]);
  });
});

describe("coleta diária", () => {
  it("registra os Posts novos dos Perfis-fonte autorizados da Cidade, com legenda e imagem", async () => {
    const { cidade, supabase } = await prepararCurador();
    const agenda = usuario();
    await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: agenda, estado: "autorizado" });
    const post = postDoInstagram();
    const armazem = armazemFalso();

    const resultado = await coletar(
      cidade.slug,
      instagramFalso({
        [agenda]: [
          post,
          postDoInstagram({ imagemUrl: null }),
          postDoInstagram({ publicadoEm: "2026-11-30T12:00:00Z" }),
        ],
      }),
      armazem,
    );

    expect(resultado).toEqual({ novos: 1, falhas: 0 });
    expect(await listarPosts({ supabase, cidade: cidade.slug })).toEqual([
      expect.objectContaining({ perfil: agenda, link: `https://www.instagram.com/p/${post.codigo}/`, status: "pendente" }),
    ]);
    expect(armazem.guardados()).toBe(1);
    const [perfil] = await listarPerfisFonte({ supabase, cidade: cidade.slug });
    expect(perfil.coletadoEm).toBe("2026-12-14T09:00:00+00:00");
  });

  it("nunca coleta perfis que recusaram ou estão pausados", async () => {
    const { cidade, supabase } = await prepararCurador();
    const recusou = usuario();
    const pausado = usuario();
    await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: recusou, estado: "recusou" });
    const { id } = await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: pausado, estado: "autorizado" });
    await mudarEstadoDoPerfil({ supabase, id, estado: "pausado" });
    const instagram = instagramFalso({ [recusou]: [postDoInstagram()], [pausado]: [postDoInstagram()] });

    expect(await coletar(cidade.slug, instagram)).toEqual({ novos: 0, falhas: 0 });
    expect(instagram.consultas).toEqual([]);
  });

  it("é idempotente e ignora posts já registrados, inclusive os colados por link", async () => {
    const { cidade, supabase } = await prepararCurador();
    const agenda = usuario();
    await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: agenda, estado: "autorizado" });
    const colado = postDoInstagram();
    await registrarPostPorLink({
      supabase,
      armazem: armazemFalso(),
      dados: { cidade: cidade.slug, link: `https://www.instagram.com/reel/${colado.codigo}/`, perfil: agenda, legenda: "", imagem: flyerDeTeste },
    });
    const instagram = instagramFalso({ [agenda]: [colado, postDoInstagram()] });

    expect(await coletar(cidade.slug, instagram)).toEqual({ novos: 1, falhas: 0 });
    expect(await coletar(cidade.slug, instagram)).toEqual({ novos: 0, falhas: 0 });
    expect(await listarPosts({ supabase, cidade: cidade.slug })).toHaveLength(2);
  });

  it("registra a falha de um perfil no painel sem deixar de coletar os outros, e limpa quando volta a funcionar", async () => {
    const { cidade, supabase } = await prepararCurador();
    const quebrado = usuario();
    const agenda = usuario();
    await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: quebrado, estado: "autorizado" });
    await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: agenda, estado: "autorizado" });

    expect(await coletar(cidade.slug, instagramFalso({ [agenda]: [postDoInstagram()] }))).toEqual({ novos: 1, falhas: 1 });
    expect(await perfisComFalha({ supabase })).toEqual([
      { cidade: cidade.slug, usuario: quebrado, falha: `@${quebrado} não é um perfil Business ou Creator.` },
    ]);

    await coletar(cidade.slug, instagramFalso({ [agenda]: [], [quebrado]: [] }));
    expect(await perfisComFalha({ supabase })).toEqual([]);
  });

  it("extrai os Posts pendentes da Cidade até o prazo, sem parar quando um falha", async () => {
    const { cidade, supabase } = await prepararCurador();
    const agenda = usuario();
    await cadastrarPerfilFonte({ supabase, cidade: cidade.slug, usuario: agenda, estado: "autorizado" });
    const armazem = armazemFalso();
    await coletar(cidade.slug, instagramFalso({ [agenda]: [postDoInstagram(), postDoInstagram()] }), armazem);
    const saidas = [{ rascunhos: "quebrado" }, { rascunhos: [rascunhoExtraido()] }];
    const extrator = { async extrair() { return saidas.shift(); } };
    const depois = new Date("2026-12-14T09:04:00Z");

    expect(
      await extrairPendentes({ supabase: admin, armazem, extrator, relogio, cidade: cidade.slug, ate: relogio.agora() }),
    ).toEqual({ extraidos: 0, falhas: 0 });
    expect(
      await extrairPendentes({ supabase: admin, armazem, extrator, relogio, cidade: cidade.slug, ate: depois }),
    ).toEqual({ extraidos: 1, falhas: 1 });
    expect(await listarRevisao({ supabase, cidade: cidade.slug })).toHaveLength(1);
    expect((await listarPosts({ supabase, cidade: cidade.slug })).map((post) => post.status).sort()).toEqual([
      "pendente",
      "processado",
    ]);
  });
});

describe("colar link de perfil Business", () => {
  it("busca flyer e legenda pelo Instagram quando o Curador não anexa", async () => {
    const { cidade, supabase } = await prepararCurador();
    const agenda = usuario();
    const post = postDoInstagram({ legenda: "Sarau quinta!" });
    const armazem = armazemFalso();
    const instagram = instagramFalso({ [agenda]: [postDoInstagram(), post] }, { [post.imagemUrl!]: flyerDeTeste });

    const registrado = await registrarPostPorLink({
      supabase,
      armazem,
      instagram,
      dados: { cidade: cidade.slug, link: `https://www.instagram.com/p/${post.codigo}/`, perfil: `@${agenda}` },
    });

    expect(registrado).toHaveProperty("id");
    const extrator = extratorFalso({ rascunhos: [] });
    await extrairPendentes({ supabase, armazem, extrator, relogio, cidade: cidade.slug, ate: new Date("2026-12-15") });
    expect(extrator.entradas[0]).toMatchObject({ imagem: flyerDeTeste, legenda: "Sarau quinta!" });
  });

  it("pede o flyer quando o post não está entre os recentes do perfil ou o perfil não é Business", async () => {
    const { cidade, supabase } = await prepararCurador();
    const agenda = usuario();
    const dados = { cidade: cidade.slug, link: "https://www.instagram.com/p/Cnaoachado/", perfil: agenda };

    await expect(
      registrarPostPorLink({ supabase, armazem: armazemFalso(), instagram: instagramFalso({ [agenda]: [postDoInstagram()] }), dados }),
    ).rejects.toThrow(PostInvalido);
    await expect(
      registrarPostPorLink({ supabase, armazem: armazemFalso(), instagram: instagramFalso({}), dados }),
    ).rejects.toThrow(/Anexe o flyer/);
    await expect(registrarPostPorLink({ supabase, armazem: armazemFalso(), dados })).rejects.toThrow(/Anexe o flyer/);
  });
});
