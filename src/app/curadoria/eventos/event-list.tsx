import Link from "next/link";
import type { CuratedEvent } from "@/use-cases/curated-events";
import { formatDate, statusLabel } from "@/lib/format";

export const pageNumber = (param: string | string[] | undefined): number =>
  typeof param === "string" && /^[1-9]\d{0,4}$/.test(param) ? Number(param) : 1;

/** The City's Events in the panel, each leading to its edit screen. */
export function EventList({
  events,
  city,
  empty,
  page,
  hasMore,
  path,
}: {
  events: CuratedEvent[];
  city: { slug: string; timeZone: string };
  empty: string;
  page: number;
  hasMore: boolean;
  /** Already with the City in the query. */
  path: string;
}) {
  return (
    <>
      {events.length === 0 ? (
        <p>{page > 1 ? "Nada nesta página." : empty}</p>
      ) : (
        <ul>
          {events.map((event) => (
            <li key={event.id}>
              <Link href={`/curadoria/eventos/${event.id}`}>{event.title}</Link> ·{" "}
              {event.session ? formatDate(event.session, city.timeZone) : "sem Sessões"}
              {event.isPaused && " · Recorrência pausada"}
              {event.status !== "confirmed" && ` · ${statusLabel[event.status]}`}
              {event.isPublished ? (
                <>
                  {" · "}
                  <Link href={`/${city.slug}/eventos/${event.id}`}>ver página</Link>
                </>
              ) : (
                " · fora do ar"
              )}
            </li>
          ))}
        </ul>
      )}
      <p>
        {page > 1 && <Link href={`${path}&pagina=${page - 1}`}>Página anterior</Link>}{" "}
        {hasMore && <Link href={`${path}&pagina=${page + 1}`}>Próxima página</Link>}
      </p>
    </>
  );
}
