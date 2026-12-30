import type { SupabaseClient } from "@supabase/supabase-js";
import type { Mailer } from "@/adapters/resend";
import type { Clock } from "@/lib/clock";
import { DuplicateProducer, getProducerPage, isDuplicateProducer } from "./producers";

/** With a message for whoever is asking. */
export class InvalidPageRequest extends Error {}

export class PageRequestNotFound extends Error {
  constructor() {
    super("Este pedido já foi resolvido ou não existe mais.");
  }
}

const ALREADY_EXISTS = "23505";
const NOT_FOUND = "P0002";
const DAY_MS = 24 * 60 * 60 * 1000;
/** As the privacy policy promises. */
const KEEP_DECLINED_DAYS = 30;
const KEEP_PENDING_DAYS = 90;

export type PageRequestInput = {
  /** An existing page; without it, producerName is the page to create. */
  producerId: number | null;
  producerName: string;
  personName: string;
  email: string;
  social: string;
};

/**
 * Needs the secret key: visitors have no permission on the table. The answer is the same whether or not the email
 * already has an account or a request.
 */
export async function requestPage({
  supabase,
  clock,
  city,
  input,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  city: string;
  input: PageRequestInput;
}): Promise<void> {
  const text = (value: string, max: number, missing: string) => {
    const trimmed = value.trim();
    if (!trimmed) throw new InvalidPageRequest(missing);
    if (trimmed.length > max) throw new InvalidPageRequest(`Use no máximo ${max} caracteres em cada campo.`);
    return trimmed;
  };
  const personName = text(input.personName, 120, "Informe o seu nome.");
  const email = text(input.email, 254, "Informe o seu e-mail.").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InvalidPageRequest("Informe um e-mail válido.");
  const social = text(input.social, 200, "Informe uma rede social.");
  if (!/^@[\w.]+$/.test(social) && !/^https?:\/\/\S+$/i.test(social)) {
    throw new InvalidPageRequest("Informe a rede social como @perfil ou com o link completo.");
  }

  let producerName: string;
  if (input.producerId !== null) {
    // Only what the public already sees: the form does not reveal other Producers.
    const page = await getProducerPage({ supabase, clock, city, id: input.producerId });
    if (!page) throw new InvalidPageRequest("Esta página não existe mais.");
    producerName = page.name;
  } else {
    producerName = text(input.producerName, 120, "Informe o nome do Produtor cultural.");
  }

  const { data: found, error: cityError } = await supabase.from("city").select("id").eq("slug", city).maybeSingle();
  if (cityError) throw cityError;
  if (!found) throw new InvalidPageRequest("Cidade não encontrada.");

  const { error } = await supabase.from("page_request").insert({
    city_id: found.id,
    producer_id: input.producerId,
    producer_name: producerName,
    person_name: personName,
    email,
    social,
    requested_at: clock.now().toISOString(),
  });
  if (error && error.code !== ALREADY_EXISTS) throw error;
}

export type PageRequest = {
  id: number;
  producer: { id: number; name: string; verified: boolean } | null;
  producerName: string;
  personName: string;
  email: string;
  social: string;
  requestedAt: Date;
  isDeclined: boolean;
};

/** Oldest first, the declined ones last. With the Curator's session, only those of their Cities show up. */
export async function listPageRequests({
  supabase,
  city,
}: {
  supabase: SupabaseClient;
  city: string;
}): Promise<PageRequest[]> {
  const { data, error } = await supabase
    .from("page_request")
    .select(
      "id, producer_name, person_name, email, social, requested_at, declined_at, producer(id, name, verified), city!inner(slug)",
    )
    .eq("city.slug", city)
    .order("declined_at", { nullsFirst: true })
    .order("requested_at")
    .overrideTypes<
      {
        id: number;
        producer_name: string;
        person_name: string;
        email: string;
        social: string;
        requested_at: string;
        declined_at: string | null;
        producer: PageRequest["producer"];
      }[],
      { merge: false }
    >();
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    producer: row.producer,
    producerName: row.producer_name,
    personName: row.person_name,
    email: row.email,
    social: row.social,
    requestedAt: new Date(row.requested_at),
    isDeclined: row.declined_at !== null,
  }));
}

/** How many wait for a decision, by City. */
export async function countPageRequests({ supabase }: { supabase: SupabaseClient }): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from("page_request")
    .select("city!inner(slug)")
    .is("declined_at", null)
    .overrideTypes<{ city: { slug: string } }[], { merge: false }>();
  if (error) throw error;
  const counts = new Map<string, number>();
  for (const { city } of data) counts.set(city.slug, (counts.get(city.slug) ?? 0) + 1);
  return counts;
}

/**
 * The person can sign in from then on. Without producerId, it is the page asked for, created if new. The email is a
 * courtesy: without it the access is still given, and the Curator is told to let the person know.
 */
export async function approvePageRequest({
  supabase,
  mailer,
  id,
  producerId = null,
  signInUrl,
}: {
  supabase: SupabaseClient;
  mailer: Mailer | null;
  id: number;
  producerId?: number | null;
  signInUrl: string;
}): Promise<{ email: string; producerName: string; notified: boolean }> {
  const { data, error } = await supabase
    .rpc("approve_page_request", { request_id: id, target_producer: producerId })
    .single<{ producer_name: string; person_name: string; email: string }>();
  if (error) {
    if (error.code === NOT_FOUND) throw new PageRequestNotFound();
    throw isDuplicateProducer(error) ? new DuplicateProducer() : error;
  }
  const { email, producer_name: producerName, person_name: personName } = data;

  let notified = false;
  try {
    if (mailer) {
      await mailer.send({
        to: email,
        subject: "Seu pedido no Borali foi aprovado",
        text: [
          `Olá, ${personName}!`,
          `Agora você cuida da página de ${producerName} no Borali. Por lá, você corrige os dados e envia os seus Eventos.`,
          `Entre com este mesmo e-mail em ${signInUrl}`,
          "Se você não fez esse pedido, responda a esta mensagem que removemos o acesso.",
        ].join("\n\n"),
      });
      notified = true;
    }
  } catch (cause) {
    console.error("The approval email was not sent", cause);
  }
  return { email, producerName, notified };
}

/** Kept for a while, in case the Curator changes their mind. */
export async function declinePageRequest({
  supabase,
  clock,
  id,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  id: number;
}): Promise<void> {
  const { data, error } = await supabase
    .from("page_request")
    .update({ declined_at: clock.now().toISOString() })
    .eq("id", id)
    .is("declined_at", null)
    .select("id");
  if (error) throw error;
  if (data.length === 0) throw new PageRequestNotFound();
}

/** As the privacy policy promises. */
export async function removeOldPageRequests({
  supabase,
  clock,
}: {
  supabase: SupabaseClient;
  clock: Clock;
}): Promise<{ removed: number }> {
  const daysAgo = (days: number) => new Date(clock.now().getTime() - days * DAY_MS).toISOString();
  const { count, error } = await supabase
    .from("page_request")
    .delete({ count: "exact" })
    .or(
      `declined_at.lt.${daysAgo(KEEP_DECLINED_DAYS)},and(declined_at.is.null,requested_at.lt.${daysAgo(KEEP_PENDING_DAYS)})`,
    );
  if (error) throw error;
  return { removed: count ?? 0 };
}
