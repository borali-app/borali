import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import type { EventStatus } from "@/use-cases/get-agenda";
import { getEvent, type EventDetails } from "@/use-cases/get-event";
import { formatDateTime, formatVenue, statusLabel } from "@/lib/format";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

type Props = PageProps<"/[city]/eventos/[id]">;

const fetchEvent = cache(async (city: string, id: string) => {
  await connection();
  if (!/^\d+$/.test(id)) return null;
  return getEvent({ supabase: serverSupabase(), city, id: Number(id) });
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, id } = await params;
  const event = await fetchEvent(city, id);
  if (!event) return {};
  const description = summarize(event);
  return {
    title: event.title,
    description,
    openGraph: {
      type: "website",
      title: event.title,
      description,
      images: event.imageUrl ? [event.imageUrl] : undefined,
    },
  };
}

export default function EventPage({ params }: Props) {
  return (
    <main>
      <Suspense fallback={<p>Carregando o evento…</p>}>
        <EventArticle params={params} />
      </Suspense>
    </main>
  );
}

async function EventArticle({ params }: Pick<Props, "params">) {
  const { city, id } = await params;
  const event = await fetchEvent(city, id);
  if (!event) notFound();

  return (
    <article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(event)).replace(/</g, "\\u003c") }}
      />
      <p>
        <Link href={`/${event.city.slug}`}>Agenda de {event.city.name}</Link>
      </p>
      <h1>{event.title}</h1>
      {event.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- external images until they are copied to our storage
        <img src={event.imageUrl} alt={`Flyer de ${event.title}`} className="flyer" />
      )}
      <p>
        {event.format} · {event.categories.join(", ")} ·{" "}
        <span className={`status status-${event.status}`}>{statusLabel[event.status]}</span>
      </p>
      {event.description && <p className="description">{event.description}</p>}
      <Details event={event} />
      <h2>Sessões</h2>
      <ul>
        {event.sessions.map((session) => (
          <li key={session.start.toISOString()}>
            <time dateTime={session.start.toISOString()}>{formatDateTime(session.start, event.city.timeZone)}</time>
            {" · "}
            {formatVenue(session.venue)}
          </li>
        ))}
      </ul>
      {event.sources.length > 0 && (
        <p>
          Fonte:{" "}
          {event.sources.map((source, index) => (
            <span key={source.profile + index}>
              {index > 0 && ", "}
              {source.link ? <a href={source.link}>@{source.profile}</a> : `@${source.profile}`}
            </span>
          ))}
        </p>
      )}
    </article>
  );
}

/** Shows only what was informed. */
function Details({ event }: { event: EventDetails }) {
  const items = [
    event.isFree !== null && (event.isFree ? "Gratuito" : "Pago"),
    event.ageRating &&
      `Classificação: ${event.ageRating === "L" ? "livre" : `${event.ageRating} anos`}`,
    event.kidsArea !== null && `Espaço kids: ${event.kidsArea ? "yes" : "não"}`,
    event.accessibility && `Acessibilidade: ${event.accessibility.join(", ")}`,
  ].filter(Boolean);
  if (items.length === 0 && !event.socials) return null;
  return (
    <ul>
      {items.map((item) => (
        <li key={String(item)}>{item}</li>
      ))}
      {event.socials && <li>Redes: {event.socials.join(", ")}</li>}
    </ul>
  );
}

function summarize(event: EventDetails): string {
  const now = systemClock.now();
  const session = event.sessions.find((session) => (session.end ?? session.start) >= now) ?? event.sessions.at(-1);
  const when = session ? `${formatDateTime(session.start, event.city.timeZone)} · ${formatVenue(session.venue)}` : "";
  return [when, event.description].filter(Boolean).join(" — ").slice(0, 200);
}

const statusSchemaOrg: Record<EventStatus, string> = {
  confirmed: "https://schema.org/EventScheduled",
  postponed: "https://schema.org/EventPostponed",
  cancelled: "https://schema.org/EventCancelled",
};

function structuredData(event: EventDetails) {
  return event.sessions.map((session) => ({
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.description || undefined,
    image: event.imageUrl ? [event.imageUrl] : undefined,
    startDate: session.start.toISOString(),
    endDate: session.end?.toISOString(),
    eventStatus: statusSchemaOrg[event.status],
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: session.venue.name,
      address: {
        "@type": "PostalAddress",
        streetAddress: session.venue.address ?? undefined,
        addressLocality: session.venue.municipality ?? event.city.name,
        addressCountry: "BR",
      },
    },
  }));
}
