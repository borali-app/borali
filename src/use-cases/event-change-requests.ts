import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Clock } from "@/lib/clock";
import { wallTimeInZone } from "@/lib/time-zone";
import { buildEventPayload, PermissionDenied, RLS_DENIED } from "./create-event";
import { accessibilityFeatures, ageRatings } from "./extract-drafts";
import { getEvent, upcomingSessions, type EventDetails } from "./get-event";
import type { ImageStore } from "./images";
import { removeUnusedImages, nextOrLast, type SessionTimes } from "./past-events";
import { listOwnProducers } from "./producer-accounts";
import { isDraftOver } from "./review";
import {
  checkFormatAndCategories,
  InvalidSubmission,
  requireSender,
  submissionSchema,
  venueText,
  withSubmissionImages,
} from "./submissions";

/** Only what changes. Unlike in a new Event, some answers may go back to "not informed". */
const changeSchema = submissionSchema
  .extend({
    ageRating: z.enum(ageRatings).nullable(),
    kidsArea: z.boolean().nullable(),
    isFree: z.boolean().nullable(),
    accessibility: z.array(z.enum(accessibilityFeatures)).nullable(),
    socials: submissionSchema.shape.socials.nullable(),
    status: z.enum(["confirmed", "postponed", "cancelled"]),
  })
  .partial();

export type ChangeRequestInput = z.input<typeof changeSchema> & {
  producerId: number;
  eventId: number;
  flyer?: Blob;
  /** null takes the current one away. */
  layoutImage?: Blob | null;
  termsVersion: string;
};

/** The names of the form's fields (see EventField), which the Curator finds already checked. */
function fieldsOf({ isFree, priceMin, priceMax, ...others }: Record<string, unknown>): string[] {
  const fields = Object.keys(others).filter((field) => others[field] !== undefined);
  return [isFree, priceMin, priceMax].some((value) => value !== undefined) ? [...fields, "price"] : fields;
}

/** Still to come, or waiting for new dates. */
const canChange = (event: EventDetails, now: Date) =>
  upcomingSessions(event, now).length > 0 || event.status === "postponed" || event.recurrence?.isPaused === true;

/** An Event linked to one of the person's own Producers; null when it is not, or can no longer change. */
export async function getOwnEvent({
  supabase,
  admin,
  clock,
  producerId,
  id,
}: {
  supabase: SupabaseClient;
  /** Accounts do not see Events. */
  admin: SupabaseClient;
  clock: Clock;
  producerId: number;
  id: number;
}): Promise<EventDetails | null> {
  const producer = (await listOwnProducers({ supabase })).find((own) => own.id === producerId);
  if (!producer) return null;
  const event = await getEvent({ supabase: admin, city: producer.city, id });
  return event && event.producers.some((linked) => linked.id === producerId) && canChange(event, clock.now()) ? event : null;
}

export type OwnEvent = { id: number; title: string; producerId: number; session: Date | null; timeZone: string };

/** The Events of the person's own Producers that can change, by date. */
export async function listOwnEvents({
  supabase,
  admin,
  clock,
}: {
  supabase: SupabaseClient;
  admin: SupabaseClient;
  clock: Clock;
}): Promise<OwnEvent[]> {
  const own = (await listOwnProducers({ supabase })).map(({ id }) => id);
  if (own.length === 0) return [];
  const { data, error } = await admin
    .from("event_producer")
    .select(
      "producer_id, event!inner(id, title, status, unpublished_at, city(time_zone), recurrence(paused), session(starts_at, over_at))",
    )
    .in("producer_id", own)
    .is("event.unpublished_at", null)
    .order("event_id", { ascending: false })
    .limit(200)
    .overrideTypes<
      {
        producer_id: number;
        event: {
          id: number;
          title: string;
          status: string;
          city: { time_zone: string };
          recurrence: { paused: boolean } | null;
          session: SessionTimes[];
        };
      }[],
      { merge: false }
    >();
  if (error) throw error;
  const now = clock.now();
  return data
    .filter(
      ({ event }) =>
        event.status === "postponed" || event.recurrence?.paused || event.session.some(({ over_at }) => new Date(over_at) >= now),
    )
    .map(({ producer_id, event }) => ({
      id: event.id,
      title: event.title,
      producerId: producer_id,
      session: nextOrLast(event.session, now),
      timeZone: event.city.time_zone,
    }))
    .sort((a, b) => (a.session?.getTime() ?? 0) - (b.session?.getTime() ?? 0));
}

/**
 * Asks for changes to an Event, which wait for the Review or, from a verified Producer, take effect at once. `admin`
 * writes, since accounts have no permission to: here is where they are checked.
 */
export async function requestEventChange({
  supabase,
  admin,
  imageStore,
  clock,
  input: { producerId, eventId, flyer, layoutImage, termsVersion, ...given },
}: {
  supabase: SupabaseClient;
  admin: SupabaseClient;
  imageStore: ImageStore;
  clock: Clock;
  input: ChangeRequestInput;
}): Promise<{ id: number; isApplied: boolean }> {
  const { producer, email } = await requireSender({ supabase, producerId, termsVersion });
  const event = await getOwnEvent({ supabase, admin, clock, producerId, id: eventId });
  if (!event) throw new InvalidSubmission("Este Evento já encerrou ou não está mais ligado à sua página.");
  const parsed = changeSchema.safeParse(given);
  if (!parsed.success) {
    throw new InvalidSubmission("Confira os campos marcados: falta alguma informação, ou algum texto está longo demais.");
  }
  const { status, ...changes } = parsed.data;
  const fields = fieldsOf({ ...changes, status, flyer, layout: layoutImage });
  if (fields.length === 0) throw new InvalidSubmission("Marque ao menos uma mudança.");
  await checkFormatAndCategories(admin, changes);
  const zone = event.city.timeZone;
  if (changes.sessions && isDraftOver({ sessions: changes.sessions }, wallTimeInZone(clock.now(), zone))) {
    throw new InvalidSubmission("Informe ao menos uma Sessão que ainda vai acontecer.");
  }

  const venue = changes.venue && venueText(changes.venue);
  // Without new Sessions, the coming ones tell the Curator how urgent it is.
  const sessions =
    changes.sessions ??
    upcomingSessions(event, clock.now()).map(({ start, end }) => ({
      start: wallTimeInZone(start, zone),
      end: end && wallTimeInZone(end, zone),
    }));
  const id = await withSubmissionImages(
    { imageStore, flyer: flyer ?? null, layoutImage: layoutImage ?? null, publish: producer.verified },
    async (images) => {
      // The database checks again whether they are verified.
      const payload = producer.verified
        ? {
            ...(await buildEventPayload(admin, {
              ...changes,
              city: producer.city,
              venue: venue === undefined ? undefined : { type: "text", text: venue },
              sessions: changes.sessions?.map(({ start, end }) => ({ start, end: end ?? undefined })),
              imageUrl: flyer && images.flyerUrl,
              layoutImageUrl: layoutImage === undefined ? undefined : images.layoutUrl,
            })),
            status,
          }
        : null;
      const { data, error } = await admin.rpc("submit_event_change", {
        account: email,
        target_producer: producer.id,
        target_event: event.id,
        terms: termsVersion,
        fields,
        new_status: status ?? null,
        input: {
          title: changes.title,
          description: changes.description,
          format: changes.format,
          categories: changes.categories,
          venue_text: venue,
          sessions,
          age_rating: changes.ageRating,
          kids_area: changes.kidsArea,
          accessibility: changes.accessibility,
          socials: changes.socials,
          is_free: changes.isFree,
          price_min: changes.isFree ? null : changes.priceMin,
          price_max: changes.isFree ? null : changes.priceMax,
          cover_charge: changes.coverCharge,
          ticket_url: changes.ticketUrl,
          lineup: changes.lineup,
          parking: changes.parking,
          contact: changes.contact,
          images: images.flyerPath ? [images.flyerPath] : [],
          layout_image: images.layoutPath,
        },
        changes: payload,
      });
      if (error) {
        throw error.code === RLS_DENIED
          ? new PermissionDenied("Seu acesso a este Evento mudou. Recarregue a página e tente de novo.")
          : error;
      }
      return data as number;
    },
  );
  if (producer.verified) {
    const replaced = [flyer && event.imageUrl, layoutImage !== undefined && event.layoutImageUrl];
    // At worst, an unused file stays in the storage.
    await removeUnusedImages({ supabase: admin, imageStore, urls: replaced.filter((url) => typeof url === "string") }).catch(
      console.error,
    );
  }
  return { id, isApplied: producer.verified };
}
