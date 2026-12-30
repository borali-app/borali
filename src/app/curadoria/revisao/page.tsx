import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { isDraftOver, listPosts, listReviewQueue, type PostStatus } from "@/use-cases/review";
import { systemClock } from "@/lib/clock";
import { instantInZone, wallTimeInZone } from "@/lib/time-zone";
import { extractionFailureMessage } from "@/lib/extraction-failure";
import { formatStart } from "@/lib/format";
import { currentMember } from "@/lib/session";
import { extractAgain } from "../posts/novo/actions";
import { DraftQueue } from "./draft-queue";

export const metadata: Metadata = {
  title: "Revisão",
  robots: { index: false },
};

const postStatusLabel: Record<PostStatus, string> = {
  pending: "pendente",
  processed: "processado",
  discarded: "descartado",
};

export default function Review({ searchParams }: PageProps<"/curadoria/revisao">) {
  return (
    <main>
      <h1>Revisão</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Queue searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Queue({ searchParams }: Pick<PageProps<"/curadoria/revisao">, "searchParams">) {
  const { supabase, member } = await currentMember();
  const query = await searchParams;
  const city = member.cities.find((c) => c.slug === query.cidade) ?? member.cities[0];
  if (!city) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;

  const [queue, posts] = await Promise.all([
    listReviewQueue({ supabase, city: city.slug }),
    listPosts({ supabase, city: city.slug }),
  ]);
  const extracted = Number(query.extraidos);
  const rejected = Number(query.rejeitados);
  const now = wallTimeInZone(systemClock.now(), city.timeZone);

  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · {city.name} ·{" "}
        <Link href={`/curadoria/posts/novo?cidade=${city.slug}`}>Colar link de post</Link>
      </p>
      {query.extraidos !== undefined && (
        <p role="status">
          {extracted === 0
            ? "O post não parece anunciar um Evento e foi descartado. Se anuncia, cole o link de novo com todas as imagens."
            : `${extracted} ${extracted === 1 ? "Rascunho extraído" : "Rascunhos extraídos"}.`}
        </p>
      )}
      {rejected > 0 && (
        <p role="status">{rejected === 1 ? "1 Rascunho rejeitado" : `${rejected} Rascunhos rejeitados`}.</p>
      )}
      {query.limite && (
        <p role="alert">Você extraiu muitos posts em pouco tempo. Espere até uma hora e tente de novo.</p>
      )}
      {query.falhou && (
        <p role="alert">
          A extração falhou. {extractionFailureMessage(query.falhou)} O post está guardado na lista de Posts abaixo.
        </p>
      )}

      <h2>Rascunhos ({queue.length})</h2>
      {queue.length === 0 ? (
        <p>Nenhum Rascunho para revisar.</p>
      ) : (
        <DraftQueue
          city={city.slug}
          drafts={queue.map((draft) => ({
            id: draft.id,
            title: draft.title || "(sem título)",
            when: draft.firstSession
              ? formatStart(instantInZone(draft.firstSession, city.timeZone), city.timeZone)
              : "sem data",
            origin: draft.origin.type === "post" ? `@${draft.origin.profile}` : `${draft.origin.isChange ? "Mudança pedida por" : "Envio de"} ${draft.origin.producer}`,
            canRejectTogether: draft.origin.type === "post",
            isOver: isDraftOver(draft, now),
          }))}
        />
      )}

      <h2>Posts</h2>
      {posts.length === 0 ? (
        <p>Nenhum post registrado.</p>
      ) : (
        <ul>
          {posts.map((post) => (
            <li key={post.id}>
              @{post.profile} · {post.link ? <a href={post.link}>post</a> : "post"} · {postStatusLabel[post.status]}
              {post.status === "pending" && (
                <form action={extractAgain.bind(null, city.slug, post.id)} className="inline">
                  <button type="submit">Extrair de novo</button>
                </form>
              )}
              {post.extractionFailure && (
                <p className="today">A última extração falhou. {extractionFailureMessage(post.extractionFailure)}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
