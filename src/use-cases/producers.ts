import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { PermissionDenied } from "./create-event";
import type { EventStatus } from "./get-agenda";
import { nextOrLast, notOverAt } from "./past-events";

export type ProducerInput = {
  name: string;
  /** The production company, when it goes by another name. */
  company: string | null;
  socials: string[] | null;
};

export type Producer = ProducerInput & {
  id: number;
  city: string;
  /** Trusted by a Curator: publishes without a Review. */
  verified: boolean;
};

/** One of those who put on an Event: a saved Producer of the City or one to create together with it. */
export type EventProducer = { type: "saved"; id: number } | ({ type: "new" } & ProducerInput);

export class InvalidProducer extends Error {}

export class ProducerNotFound extends Error {
  constructor() {
    super("Produtor cultural não encontrado.");
  }
}

export class DuplicateProducer extends Error {
  constructor() {
    super("Já existe um Produtor cultural com esse nome nesta Cidade. Recarregue a página e escolha-o na lista.");
  }
}

export const isDuplicateProducer = (error: { code: string; message: string }): boolean =>
  error.code === "23505" && error.message.includes("producer_name_idx");

export const producerPayload = (producer: EventProducer) =>
  producer.type === "saved" ? { id: producer.id } : clean(producer);

const clean = ({ name, company, socials }: ProducerInput): ProducerInput => ({
  name: name.trim(),
  company: company?.trim() || null,
  socials: socials?.length ? socials : null,
});

const columns = "id, name, company, socials, verified, city!inner(slug)";
type ProducerRow = ProducerInput & { id: number; verified: boolean; city: { slug: string } };
const toProducer = ({ city, ...producer }: ProducerRow): Producer => ({ ...producer, city: city.slug });

/** With the Curator's session, only the Producers of their Cities show up. */
export async function listProducers({
  supabase,
  city,
}: {
  supabase: SupabaseClient;
  city?: string;
}): Promise<Producer[]> {
  let query = supabase.from("producer").select(columns);
  if (city) query = query.eq("city.slug", city);
  const { data, error } = await query.order("name").overrideTypes<ProducerRow[], { merge: false }>();
  if (error) throw error;
  return data.map(toProducer);
}

export async function getProducer({ supabase, id }: { supabase: SupabaseClient; id: number }): Promise<Producer | null> {
  const { data, error } = await supabase
    .from("producer")
    .select(columns)
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<ProducerRow, { merge: false }>();
  if (error) throw error;
  return data && toProducer(data);
}

export async function updateProducer({
  supabase,
  id,
  input,
}: {
  supabase: SupabaseClient;
  id: number;
  input: ProducerInput;
}): Promise<{ city: string }> {
  if (!input.name.trim()) throw new InvalidProducer("Informe o nome do Produtor cultural.");
  const { data, error } = await supabase
    .from("producer")
    .update(clean(input))
    .eq("id", id)
    .select("city!inner(slug)")
    .overrideTypes<{ city: { slug: string } }[], { merge: false }>();
  if (error) {
    throw isDuplicateProducer(error)
      ? new InvalidProducer("Já existe um Produtor cultural com esse nome nesta Cidade.")
      : error;
  }
  if (data.length === 0) throw new ProducerNotFound();
  return { city: data[0].city.slug };
}

/** Only a Curator of the City. Takes effect on the next submission; Events already published stay. */
export async function setProducerVerified({
  supabase,
  id,
  verified,
}: {
  supabase: SupabaseClient;
  id: number;
  verified: boolean;
}): Promise<void> {
  const { error } = await supabase.rpc("set_producer_verified", { target_producer: id, trusted: verified });
  if (error?.code === "42501") throw new PermissionDenied();
  if (error) throw error;
}

export type ProducerEvent = {
  id: number;
  title: string;
  status: EventStatus;
  /** The next Session or, in a Past Event, the last one. */
  session: Date;
  /** Its Recurrence is paused: no next dates for now, but it is not over. */
  isPaused: boolean;
};

export type ProducerPage = Omit<Producer, "city" | "verified"> & {
  city: { slug: string; name: string; timeZone: string };
  /** By next Session. */
  upcoming: ProducerEvent[];
  /** Newest records first, a page at a time; within the page, by last Session. */
  past: ProducerEvent[];
  hasMorePast: boolean;
};

type EventRow = {
  id: number;
  title: string;
  status: EventStatus;
  session: { starts_at: string; ends_at: string | null }[];
  recurrence: { paused: boolean } | null;
};

const PAGE_SIZE = 50;

/** For the public. Without any published Event, there is no page: nobody sees a Producer whose Events were taken down. */
export async function getProducerPage({
  supabase,
  clock,
  city,
  id,
  pastPage = 1,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  city: string;
  id: number;
  pastPage?: number;
}): Promise<ProducerPage | null> {
  const { data: producer, error } = await supabase
    .from("producer")
    .select("id, name, company, socials, city!inner(slug, name, time_zone), event_producer!inner(event!inner(id))")
    .eq("id", id)
    .eq("city.slug", city)
    .is("event_producer.event.unpublished_at", null)
    .limit(1, { referencedTable: "event_producer" })
    .maybeSingle()
    .overrideTypes<
      ProducerInput & { id: number; city: { slug: string; name: string; time_zone: string } },
      { merge: false }
    >();
  if (error) throw error;
  if (!producer) return null;

  const now = clock.now();
  const events = (extra = "") =>
    supabase
      .from("event")
      .select(`id, title, status, recurrence(paused), event_producer!inner(producer_id), session!inner(starts_at, ends_at)${extra}`)
      .eq("event_producer.producer_id", id)
      .is("unpublished_at", null)
      .order("id", { ascending: false });
  const from = (pastPage - 1) * PAGE_SIZE;
  const [upcoming, past] = await Promise.all([
    events().or(notOverAt(now), { referencedTable: "session" }).overrideTypes<EventRow[], { merge: false }>(),
    events(", current:session()")
      .or(notOverAt(now), { referencedTable: "current" })
      .is("current", null)
      // One more than the page, to know whether there is a next one.
      .range(from, from + PAGE_SIZE)
      .overrideTypes<EventRow[], { merge: false }>(),
  ]);
  if (upcoming.error) throw upcoming.error;
  if (past.error) throw past.error;

  const toEvent = ({ id, title, status, session, recurrence }: EventRow): ProducerEvent => ({
    id,
    title,
    status,
    session: nextOrLast(session, now)!,
    isPaused: recurrence?.paused ?? false,
  });
  return {
    id: producer.id,
    name: producer.name,
    company: producer.company,
    socials: producer.socials,
    city: { slug: producer.city.slug, name: producer.city.name, timeZone: producer.city.time_zone },
    upcoming: upcoming.data.map(toEvent).sort((a, b) => a.session.getTime() - b.session.getTime()),
    past: past.data
      .slice(0, PAGE_SIZE)
      .map(toEvent)
      .sort((a, b) => b.session.getTime() - a.session.getTime()),
    hasMorePast: past.data.length > PAGE_SIZE,
  };
}
