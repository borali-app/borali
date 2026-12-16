import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listarPerfisFonte, type EstadoDoPerfil } from "@/casos-de-uso/perfis-fonte";
import { formatarDataHora } from "@/lib/formatar";
import { membroAtual } from "@/lib/sessao";
import { mudarEstado } from "./acoes";
import { FormularioDePerfil } from "./formulario-de-perfil";

export const metadata: Metadata = {
  title: "Perfis-fonte",
  robots: { index: false },
};

const nomesDosEstados: Record<EstadoDoPerfil, string> = {
  autorizado: "coleta ativa",
  pausado: "pausado",
  recusou: "recusou",
};

export default function PerfisFonte({ searchParams }: PageProps<"/curadoria/perfis">) {
  return (
    <main>
      <h1>Perfis-fonte</h1>
      <p>Perfis do Instagram que autorizaram a coleta diária. Quem recusou nunca é coletado.</p>
      <Suspense fallback={<p>Carregando…</p>}>
        <Perfis searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Perfis({ searchParams }: Pick<PageProps<"/curadoria/perfis">, "searchParams">) {
  const { supabase, membro } = await membroAtual();
  const parametros = await searchParams;
  const cidade = membro.cidades.find((c) => c.slug === parametros.cidade) ?? membro.cidades[0];
  if (!cidade) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;
  const perfis = await listarPerfisFonte({ supabase, cidade: cidade.slug });

  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · {cidade.nome}
      </p>
      <FormularioDePerfil cidade={cidade.slug} />

      <h2>Cadastrados ({perfis.length})</h2>
      {perfis.length === 0 ? (
        <p>Nenhum Perfil-fonte cadastrado.</p>
      ) : (
        <ul>
          {perfis.map((perfil) => (
            <li key={perfil.id}>
              <a href={`https://www.instagram.com/${perfil.usuario}/`}>@{perfil.usuario}</a> ·{" "}
              {nomesDosEstados[perfil.estado]}
              {perfil.coletadoEm &&
                ` · última coleta em ${formatarDataHora(new Date(perfil.coletadoEm), cidade.fusoHorario)}`}
              {perfil.estado === "autorizado" && perfil.falha && (
                <p role="alert">
                  Falhou em {formatarDataHora(new Date(perfil.falhouEm!), cidade.fusoHorario)}: {perfil.falha}
                </p>
              )}
              {perfil.estado === "autorizado" && (
                <form action={mudarEstado.bind(null, perfil.id, "pausado")} className="em-linha">
                  <button type="submit">Pausar</button>
                </form>
              )}
              {perfil.estado !== "autorizado" && (
                <form action={mudarEstado.bind(null, perfil.id, "autorizado")} className="em-linha">
                  <button type="submit">{perfil.estado === "pausado" ? "Retomar" : "Autorizou"}</button>
                </form>
              )}
              {perfil.estado !== "recusou" && (
                <form action={mudarEstado.bind(null, perfil.id, "recusou")} className="em-linha">
                  <button type="submit">Recusou</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
