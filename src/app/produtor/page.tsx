import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/entrar/actions";
import { systemClock } from "@/lib/clock";
import { formatDateTime, formatStart } from "@/lib/format";
import { serverSupabase } from "@/lib/server-supabase";
import { currentProducers, userSupabase } from "@/lib/session";
import { listOwnEvents } from "@/use-cases/event-change-requests";
import { listSubmissions, type Submission } from "@/use-cases/submissions";

export const metadata: Metadata = { title: "Suas páginas", robots: { index: false } };

export default function OwnPages({ searchParams }: PageProps<"/produtor">) {
  return (
    <main>
      <h1>Suas páginas de Produtor cultural</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <PageList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function PageList({ searchParams }: Pick<PageProps<"/produtor">, "searchParams">) {
  const producers = await currentProducers();
  const { salvo: saved, enviado: sent, publicado: published, mudou: changed, pedido: requested } = await searchParams;
  const [supabase, admin] = [await userSupabase(), serverSupabase()];
  const [events, submissions] = await Promise.all([
    listOwnEvents({ supabase, admin, clock: systemClock }),
    listSubmissions({ supabase, admin }),
  ]);
  return (
    <>
      {saved && <p role="status">Página salva.</p>}
      {published && <p role="status">Evento publicado. Ele já está na agenda.</p>}
      {sent && <p role="status">Evento enviado. Agora ele aguarda a Revisão de um Curador.</p>}
      {changed && <p role="status">Mudanças publicadas. Elas já estão na agenda.</p>}
      {requested && <p role="status">Mudanças enviadas. Agora elas aguardam a Revisão de um Curador.</p>}
      <ul>
        {producers.map((producer) => (
          <li key={producer.id}>
            {producer.name}: <Link href={`/produtor/${producer.id}/enviar`}>enviar Evento</Link> ·{" "}
            <Link href={`/produtor/${producer.id}`}>editar</Link> ·{" "}
            <Link href={`/${producer.city}/produtores/${producer.id}`}>ver página</Link>
          </li>
        ))}
      </ul>
      <p>A página fica visível para o público quando tem ao menos um Evento na agenda.</p>
      <h2>Seus Eventos na agenda</h2>
      {events.length === 0 ? (
        <p>Nenhum Evento por vir ligado às suas páginas.</p>
      ) : (
        <ul>
          {events.map((event) => (
            <li key={`${event.producerId}-${event.id}`}>
              {event.title}
              {event.session && ` · ${formatStart(event.session, event.timeZone)}`} ·{" "}
              <Link href={`/produtor/${event.producerId}/eventos/${event.id}`} aria-label={`mudar ${event.title}`}>
                mudar
              </Link>
            </li>
          ))}
        </ul>
      )}
      <h2>O que você enviou</h2>
      {submissions.length === 0 ? (
        <p>Nenhum Evento enviado ainda.</p>
      ) : (
        <ul>
          {submissions.map((submission) => (
            <li key={submission.id}>
              {submission.isChange && "Mudança em "}
              {submission.title} · {submission.producer.name} · enviado em{" "}
              {formatDateTime(submission.submittedAt, submission.timeZone)} · <Progress submission={submission} />
            </li>
          ))}
        </ul>
      )}
      <form action={signOut}>
        <button type="submit">Sair</button>
      </form>
    </>
  );
}

function Progress({ submission }: { submission: Submission }) {
  if (submission.status === "in-review") return "em Revisão";
  if (submission.status === "rejected") return <>recusado. Motivo: {submission.reason}</>;
  if (!submission.isPublished) return "aprovado, mas fora do ar";
  if (submission.isChange) return <>aceita: <Link href={`/${submission.producer.city}/eventos/${submission.eventId}`}>ver Evento</Link></>;
  return <Link href={`/${submission.producer.city}/eventos/${submission.eventId}`}>no ar</Link>;
}
