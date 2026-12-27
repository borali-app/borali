import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { formatDateTime, formatVenue } from "@/lib/format";
import type { EventStatus } from "./get-agenda";
import { deliverClaimed, type Delivery, type DeliveryTotal, type PushSender } from "./push-delivery";

const MAX_TTL_SECONDS = 3 * 24 * 60 * 60;

type RecordedSession = { start: string; venue_id: number | null; venue_text: string | null };

type ClaimedNotice = {
  subscription_id: number;
  key: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  event_id: number;
  title: string;
  city_slug: string;
  time_zone: string;
  /** null when it did not change. */
  old_status: EventStatus | null;
  status: EventStatus;
  /** null when they did not change. */
  old_sessions: RecordedSession[] | null;
  sessions: RecordedSession[];
};

type UpcomingSession = { start: Date; venue: string };

/**
 * Tells whoever had saved an Event that it was cancelled, postponed or confirmed again, or that a coming Session
 * changed. Running again only sends what is missing.
 */
export function sendChangeNotices({
  supabase,
  clock,
  sender,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  sender: PushSender;
}): Promise<DeliveryTotal> {
  return deliverClaimed({
    supabase,
    clock,
    sender,
    kind: "change",
    async claim(now, maxCount) {
      const { data, error } = await supabase.rpc("claim_change_notices", { at: now.toISOString(), max_count: maxCount });
      if (error) throw error;
      const notices = data as ClaimedNotice[];
      const venues = await venueNames(supabase, notices);
      return notices.map((notice) => toDelivery(notice, venues, now));
    },
  });
}

async function venueNames(supabase: SupabaseClient, notices: ClaimedNotice[]): Promise<Map<number, string>> {
  const ids = new Set(
    notices.flatMap(({ old_sessions, sessions }) =>
      [...(old_sessions ?? []), ...sessions].flatMap(({ venue_id }) => venue_id ?? []),
    ),
  );
  if (ids.size === 0) return new Map();
  const { data, error } = await supabase.from("venue").select("id, name, municipality").in("id", [...ids]);
  if (error) throw error;
  return new Map(data.map((venue) => [venue.id, formatVenue(venue)]));
}

/** null when nothing that matters to who will go has changed, such as in Sessions already past. */
function toDelivery(notice: ClaimedNotice, venues: Map<number, string>, now: Date): Delivery | null {
  const upcoming = (sessions: RecordedSession[]): UpcomingSession[] =>
    sessions
      .map(({ start, venue_id, venue_text }) => ({
        start: new Date(start),
        venue: (venue_id !== null && venues.get(venue_id)) || (venue_text ?? ""),
      }))
      .filter(({ start }) => start > now);
  const after = upcoming(notice.sessions);
  const before = notice.old_sessions ? upcoming(notice.old_sessions) : after;
  const body = describeChange({ before, after, oldStatus: notice.old_status, status: notice.status, timeZone: notice.time_zone });
  if (!body) return null;

  // Once the first of the Sessions starts, it is too late to tell.
  const first = Math.min(...[...before, ...after].map(({ start }) => start.getTime()));
  const secondsLeft = Math.floor((first - now.getTime()) / 1000);
  return {
    subscriptionId: notice.subscription_id,
    key: notice.key,
    target: { endpoint: notice.endpoint, p256dh: notice.p256dh, auth: notice.auth },
    message: {
      title: notice.title,
      body,
      path: `/${notice.city_slug}/eventos/${notice.event_id}`,
      // The Reminder's: takes the place of one with the old information.
      tag: `event-${notice.event_id}`,
    },
    ttlSeconds: Math.min(MAX_TTL_SECONDS, Math.max(60, secondsLeft)),
  };
}

function describeChange({
  before,
  after,
  oldStatus,
  status,
  timeZone,
}: {
  before: UpcomingSession[];
  after: UpcomingSession[];
  oldStatus: EventStatus | null;
  status: EventStatus;
  timeZone: string;
}): string | null {
  if (before.length === 0 && after.length === 0) return null;
  const statusChanged = oldStatus !== null && oldStatus !== status;
  if (status !== "confirmed") {
    if (!statusChanged) return null;
    return status === "cancelled"
      ? "Este Evento foi cancelado."
      : "Este Evento foi adiado. A nova data ainda não foi confirmada.";
  }

  const next = after[0]
    ? `Próxima Sessão: ${[formatDateTime(after[0].start, timeZone), after[0].venue].filter(Boolean).join(" · ")}`
    : "Não há outra Sessão prevista.";
  if (statusChanged) return `Este Evento está confirmado de novo. ${next}`;

  const at = (sessions: UpcomingSession[], { start }: UpcomingSession) =>
    sessions.find((session) => session.start.getTime() === start.getTime());
  const gone = before.filter((session) => !at(after, session));
  const added = after.some((session) => !at(before, session));
  const venueChanged = before.some((session) => {
    const same = at(after, session);
    return same && same.venue !== session.venue;
  });
  // More dates change nobody's plans.
  if (gone.length === 0) return venueChanged ? `Mudou de Local. ${next}` : null;
  if (added) return `Mudou de data ou horário${venueChanged ? " e de Local" : ""}. ${next}`;
  return gone.length === 1
    ? `A Sessão de ${formatDateTime(gone[0].start, timeZone)} não vai mais acontecer. ${next}`
    : `${gone.length} Sessões não vão mais acontecer. ${next}`;
}
