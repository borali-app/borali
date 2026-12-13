import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import type { StatusDoEvento } from "@/casos-de-uso/consultar-agenda";
import { consultarEvento, type Evento } from "@/casos-de-uso/consultar-evento";
import { formatarDataHora, formatarLocal, nomeDoStatus } from "@/lib/formatar";
import { relogioDoSistema } from "@/lib/relogio";
import { supabaseServidor } from "@/lib/supabase-servidor";

type Props = PageProps<"/[cidade]/eventos/[id]">;

const buscarEvento = cache(async (cidade: string, id: string) => {
  await connection();
  if (!/^\d+$/.test(id)) return null;
  return consultarEvento({ supabase: supabaseServidor(), cidade, id: Number(id) });
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { cidade, id } = await params;
  const evento = await buscarEvento(cidade, id);
  if (!evento) return {};
  const descricao = resumir(evento);
  return {
    title: evento.titulo,
    description: descricao,
    openGraph: {
      type: "website",
      title: evento.titulo,
      description: descricao,
      images: evento.imagemUrl ? [evento.imagemUrl] : undefined,
    },
  };
}

export default function PaginaDoEvento({ params }: Props) {
  return (
    <main>
      <Suspense fallback={<p>Carregando o evento…</p>}>
        <DetalhesDoEvento params={params} />
      </Suspense>
    </main>
  );
}

async function DetalhesDoEvento({ params }: Pick<Props, "params">) {
  const { cidade, id } = await params;
  const evento = await buscarEvento(cidade, id);
  if (!evento) notFound();

  return (
    <article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(dadosEstruturados(evento)).replace(/</g, "\\u003c") }}
      />
      <p>
        <Link href={`/${evento.cidade.slug}`}>Agenda de {evento.cidade.nome}</Link>
      </p>
      <h1>{evento.titulo}</h1>
      {evento.imagemUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- imagens externas até a cópia para o nosso storage
        <img src={evento.imagemUrl} alt={`Flyer de ${evento.titulo}`} className="flyer" />
      )}
      <p>
        {evento.formato} · {evento.categorias.join(", ")} ·{" "}
        <span className={`status status-${evento.status}`}>{nomeDoStatus[evento.status]}</span>
      </p>
      {evento.descricao && <p className="descricao">{evento.descricao}</p>}
      <Detalhes evento={evento} />
      <h2>Sessões</h2>
      <ul>
        {evento.sessoes.map((sessao) => (
          <li key={sessao.inicio.toISOString()}>
            <time dateTime={sessao.inicio.toISOString()}>{formatarDataHora(sessao.inicio, evento.cidade.fusoHorario)}</time>
            {" · "}
            {formatarLocal(sessao.local)}
          </li>
        ))}
      </ul>
      {evento.fontes.length > 0 && (
        <p>
          Fonte:{" "}
          {evento.fontes.map((fonte, indice) => (
            <span key={fonte.perfil + indice}>
              {indice > 0 && ", "}
              {fonte.link ? <a href={fonte.link}>@{fonte.perfil}</a> : `@${fonte.perfil}`}
            </span>
          ))}
        </p>
      )}
    </article>
  );
}

/** Mostra só o que foi informado. */
function Detalhes({ evento }: { evento: Evento }) {
  const itens = [
    evento.classificacaoIndicativa &&
      `Classificação: ${evento.classificacaoIndicativa === "L" ? "livre" : `${evento.classificacaoIndicativa} anos`}`,
    evento.espacoKids !== null && `Espaço kids: ${evento.espacoKids ? "sim" : "não"}`,
    evento.acessibilidade && `Acessibilidade: ${evento.acessibilidade.join(", ")}`,
  ].filter(Boolean);
  if (itens.length === 0 && !evento.redes) return null;
  return (
    <ul>
      {itens.map((item) => (
        <li key={String(item)}>{item}</li>
      ))}
      {evento.redes && <li>Redes: {evento.redes.join(", ")}</li>}
    </ul>
  );
}

function resumir(evento: Evento): string {
  const agora = relogioDoSistema.agora();
  const sessao = evento.sessoes.find((sessao) => (sessao.fim ?? sessao.inicio) >= agora) ?? evento.sessoes.at(-1);
  const quando = sessao ? `${formatarDataHora(sessao.inicio, evento.cidade.fusoHorario)} · ${formatarLocal(sessao.local)}` : "";
  return [quando, evento.descricao].filter(Boolean).join(" — ").slice(0, 200);
}

const statusSchemaOrg: Record<StatusDoEvento, string> = {
  confirmado: "https://schema.org/EventScheduled",
  adiado: "https://schema.org/EventPostponed",
  cancelado: "https://schema.org/EventCancelled",
};

function dadosEstruturados(evento: Evento) {
  return evento.sessoes.map((sessao) => ({
    "@context": "https://schema.org",
    "@type": "Event",
    name: evento.titulo,
    description: evento.descricao || undefined,
    image: evento.imagemUrl ? [evento.imagemUrl] : undefined,
    startDate: sessao.inicio.toISOString(),
    endDate: sessao.fim?.toISOString(),
    eventStatus: statusSchemaOrg[evento.status],
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: sessao.local.nome,
      address: {
        "@type": "PostalAddress",
        streetAddress: sessao.local.endereco ?? undefined,
        addressLocality: sessao.local.municipio ?? evento.cidade.nome,
        addressCountry: "BR",
      },
    },
  }));
}
