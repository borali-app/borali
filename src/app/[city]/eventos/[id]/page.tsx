import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import type { EventStatus } from "@/use-cases/get-agenda";
import { getEvent, upcomingSessions, type EventDetails, type SessionVenue } from "@/use-cases/get-event";
import { googleCalendarUrl } from "@/lib/calendar";
import { destinationText, googleMapsUrl, uberUrl } from "@/lib/directions";
import { formatAgeRating, formatDay, formatEnd, formatLongDay, formatMoney, formatPrice, formatStart, formatTime, formatVenue, statusLabel } from "@/lib/format";
import { formatRecurrence } from "@/lib/recurrence";
import { systemClock } from "@/lib/clock";
import { vapidKeys } from "@/lib/vapid";
import { wallTimeInZone } from "@/lib/time-zone";
import { serverSupabase } from "@/lib/server-supabase";
import { requestOrigin } from "@/lib/session";
import { Social } from "../../social";
import { PushSync } from "../../push-sync";
import { Open99Button, ShareButton } from "./event-actions";
import { SaveButton } from "./save-button";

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
    // Out of the agenda, it is only an archive: the link works, but searches do not lead to it.
    robots: upcomingSessions(event, systemClock.now()).length === 0 ? { index: false } : undefined,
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
  const path = `/${event.city.slug}/eventos/${event.id}`;
  const upcoming = upcomingSessions(event, systemClock.now());
  // The date of a postponed or cancelled Event is no longer something to put on the calendar.
  const next = event.status === "confirmed" ? upcoming[0] : undefined;
  // A Recurrence piles up past dates; only the next ones matter, or the last one when it is over.
  const sessions = !event.recurrence ? event.sessions : upcoming.length > 0 ? upcoming : event.sessions.slice(-1);
  const venues = uniqueVenues(upcoming.map((session) => session.venue));

  return (
    <article className="event bleed top on-highlight">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData({ ...event, sessions })).replace(/</g, "\\u003c") }}
      />
      <p>
        <Link href={`/${event.city.slug}`}>Agenda de {event.city.name}</Link> ·{" "}
        <Link href={`/${event.city.slug}/salvos`}>Salvos</Link>
      </p>
      <h1>{event.title}</h1>
      {upcoming.length === 0 && (
        <p>
          <strong className="status status-over">
            {event.recurrence?.isPaused ? "Programação pausada" : "Evento encerrado"}
          </strong>
        </p>
      )}
      {event.imageUrl && (
        <div className="poster bleed on-strong">
          {/* eslint-disable-next-line @next/next/no-img-element -- external images until they are copied to our storage */}
          <img src={event.imageUrl} alt={`Flyer de ${event.title}`} className="flyer" />
        </div>
      )}
      {next && <AtAGlance event={event} session={next} />}
      <p>
        {event.format} · {event.categories.join(", ")} ·{" "}
        <span className={`status status-${event.status}`}>{statusLabel[event.status]}</span>
      </p>
      {event.producers.length > 0 && (
        <p>
          {event.producers.length > 1 ? "Produtores culturais" : "Produtor cultural"}:{" "}
          {event.producers.map((producer, index) => (
            <span key={producer.id}>
              {index > 0 && ", "}
              <Link href={`/${event.city.slug}/produtores/${producer.id}`}>{producer.name}</Link>
              {producer.company && ` (${producer.company})`}
            </span>
          ))}
        </p>
      )}
      {event.description && <p className="description">{event.description}</p>}
      {event.ticketUrl && upcoming.length > 0 && (
        <p>
          <a href={event.ticketUrl} rel="noopener nofollow">
            Ingressos
          </a>
        </p>
      )}
      {event.recurrence && upcoming.length > 0 && <p>{formatRecurrence(event.recurrence)}.</p>}
      {/* A single one is already at a glance. */}
      {(sessions.length > 1 || !next) && (
        <>
          <h2>Sessões</h2>
          <ul>
            {sessions.map((session) => (
              <li key={session.start.toISOString()}>
                <time dateTime={session.start.toISOString()}>{formatStart(session.start, event.city.timeZone)}</time>{" "}
                {formatEnd(session, event.city.timeZone)}
                {" · "}
                {formatVenue(session.venue)}
              </li>
            ))}
          </ul>
        </>
      )}
      <ul className="actions">
        <li className="save">
          <SaveButton
            eventId={event.id}
            canSave={upcoming.length > 0}
            push={{ city: event.city.slug, vapidKey: vapidKeys()?.publicKey }}
          />
          <PushSync city={event.city.slug} />
        </li>
        {next && (
          <>
            <li>
              <a href={googleCalendarUrl(event, next, `${await requestOrigin()}${path}`)}>Adicionar ao Google Agenda</a>
            </li>
            <li>
              <a href={`${path}/agenda.ics`}>Baixar para outra agenda (.ics)</a>
            </li>
          </>
        )}
        <li>
          <ShareButton title={event.title} path={path} />
        </li>
      </ul>
      {venues.map((venue) => (
        <Directions key={venue.id ?? venue.name} venue={venue} cityName={event.city.name} />
      ))}
      {event.lineup && (
        <section>
          <h2>Programação</h2>
          <ol className="lineup" role="list">
            {event.lineup.map(({ time, name }, index) => (
              <li key={index}>
                {time && <time dateTime={time}>{time}</time>} {name}
              </li>
            ))}
          </ol>
        </section>
      )}
      {event.layoutImageUrl && (
        <section>
          <h2>Layout do local</h2>
          {/* eslint-disable-next-line @next/next/no-img-element -- already resized when stored */}
          <img src={event.layoutImageUrl} alt={`Layout do local de ${event.title}`} loading="lazy" className="flyer" />
        </section>
      )}
      <Details event={event} />
      <Accessibility event={event} />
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
      {event.submittedBy.length > 0 && <p>Enviado por: {event.submittedBy.map(({ name }) => name).join(", ")}</p>}
    </article>
  );
}

/** The next Session and the price, written large. */
function AtAGlance({ event, session }: { event: EventDetails; session: EventDetails["sessions"][number] }) {
  const zone = event.city.timeZone;
  const price = formatPrice(event);
  return (
    <div className="glance bleed on-strong">
      <div>
        <p className="big">
          <time dateTime={session.start.toISOString()}>
            {session.allDay ? formatDay(session.start, zone) : formatTime(session.start, zone)}
          </time>
        </p>
        {!session.allDay && <p>{formatLongDay(session.start, zone)}</p>}
        <p>{formatEnd(session, zone)}</p>
        <p>{formatVenue(session.venue)}</p>
      </div>
      {(price || event.ageRating) && (
        <div>
          {price && <p className="big">{price}</p>}
          {event.ageRating && <p>{event.ageRating === "L" ? "Livre para todas as idades" : `Classificação ${formatAgeRating(event.ageRating)}`}</p>}
        </div>
      )}
    </div>
  );
}

function uniqueVenues(venues: SessionVenue[]): SessionVenue[] {
  return [...new Map(venues.map((venue) => [venue.id ?? venue.name, venue])).values()];
}

function Directions({ venue, cityName }: { venue: SessionVenue; cityName: string }) {
  const uber = uberUrl(venue);
  return (
    <section>
      <h2>Como chegar: {venue.name}</h2>
      {venue.address && <p>{venue.address}</p>}
      <ul className="actions">
        <li>
          <a href={googleMapsUrl(venue, cityName)}>Google Maps</a>
        </li>
        {uber && (
          <li>
            <a href={uber}>Uber</a>
          </li>
        )}
        <li>
          <Open99Button destination={destinationText(venue)} />
        </li>
      </ul>
    </section>
  );
}

/** Shows only what was informed. */
function Details({ event }: { event: EventDetails }) {
  const price = formatPrice(event);
  const items = [
    price && (price === "Gratuito" || price === "Pago" ? price : `Ingresso: ${price}`),
    event.coverCharge !== null &&
      `Couvert artístico: ${event.coverCharge === 0 ? "não cobra" : formatMoney(event.coverCharge)}`,
    event.ageRating && `Classificação: ${formatAgeRating(event.ageRating).toLowerCase()}`,
    event.kidsArea !== null && `Espaço kids: ${event.kidsArea ? "sim" : "não"}`,
    event.parking && `Estacionamento: ${event.parking.join(", ").toLowerCase()}`,
  ].filter(Boolean);
  if (items.length === 0 && !event.contact && !event.socials) return null;
  return (
    <section>
      <h2>Informações</h2>
      <ul>
        {items.map((item) => (
          <li key={String(item)}>{item}</li>
        ))}
        {event.contact && (
          <li>
            Contato: <Contact text={event.contact} />
          </li>
        )}
        {event.socials && (
          <li>
            Redes:{" "}
            {event.socials.map((social, index) => (
              <span key={social + index}>
                {index > 0 && ", "}
                <Social text={social} />
              </span>
            ))}
          </li>
        )}
      </ul>
    </section>
  );
}

/** What the Event offers together with what its Venues have. */
function Accessibility({ event }: { event: EventDetails }) {
  const venues = uniqueVenues(event.sessions.map((session) => session.venue));
  const features = [
    ...(event.accessibility ?? []).map((feature) => ({ feature, where: "" })),
    ...venues.flatMap((venue) =>
      (venue.accessibility ?? []).map((feature) => ({ feature, where: venues.length > 1 ? ` (${venue.name})` : "" })),
    ),
  ];
  if (features.length === 0) return null;
  return (
    <section>
      <h2>Acessibilidade</h2>
      <ul>
        {features.map(({ feature, where }) => (
          <li key={feature + where}>
            {feature}
            {where}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Contact({ text }: { text: string }) {
  if (/^\S+@\S+\.\S+$/.test(text)) return <a href={`mailto:${text}`}>{text}</a>;
  const digits = text.replace(/\D/g, "");
  const isPhone = /^[\d\s()+.-]+$/.test(text) && digits.length >= 8 && digits.length <= 13;
  return isPhone ? <a href={`tel:${text.trim().startsWith("+") ? "+" : ""}${digits}`}>{text}</a> : text;
}

function summarize(event: EventDetails): string {
  const session = upcomingSessions(event, systemClock.now())[0] ?? event.sessions.at(-1);
  const when = session ? `${formatStart(session.start, event.city.timeZone)} · ${formatVenue(session.venue)}` : "";
  return [when, event.description].filter(Boolean).join(" — ").slice(0, 200);
}

const statusSchemaOrg: Record<EventStatus, string> = {
  confirmed: "https://schema.org/EventScheduled",
  postponed: "https://schema.org/EventPostponed",
  cancelled: "https://schema.org/EventCancelled",
};

function structuredData(event: EventDetails) {
  const localDay = (instant: Date) => wallTimeInZone(instant, event.city.timeZone).slice(0, 10);
  return event.sessions.map((session) => ({
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.description || undefined,
    image: event.imageUrl ? [event.imageUrl] : undefined,
    startDate: session.allDay ? localDay(session.start) : session.start.toISOString(),
    endDate: session.end && session.allDay ? localDay(session.end) : session.end?.toISOString(),
    eventStatus: statusSchemaOrg[event.status],
    isAccessibleForFree: event.isFree ?? undefined,
    offers:
      event.priceMin !== null
        ? {
            "@type": "AggregateOffer",
            lowPrice: event.priceMin,
            highPrice: event.priceMax ?? event.priceMin,
            priceCurrency: "BRL",
            url: event.ticketUrl ?? undefined,
          }
        : undefined,
    organizer:
      event.producers.length > 0 ? event.producers.map(({ name }) => ({ "@type": "Organization", name })) : undefined,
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
