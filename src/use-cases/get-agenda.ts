import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";

export type EventStatus = "confirmed" | "postponed" | "cancelled";

export type AgendaSession = {
  start: Date;
  end: Date | null;
  venue: { name: string; municipality: string | null };
  event: {
    id: number;
    title: string;
    status: EventStatus;
    format: string;
    categories: string[];
  };
};

export type Agenda = {
  city: { slug: string; name: string; timeZone: string };
  sessions: AgendaSession[];
};

type SessionRow = {
  starts_at: string;
  ends_at: string | null;
  venue_text: string | null;
  venue: { name: string; municipality: string } | null;
  event: {
    id: number;
    title: string;
    status: EventStatus;
    format: { name: string };
    category: { name: string }[];
  };
};

export async function getAgenda({
  supabase,
  clock,
  city: slug,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  city: string;
}): Promise<Agenda | null> {
  const { data: city, error: cityError } = await supabase
    .from("city")
    .select("id, slug, name, time_zone")
    .eq("slug", slug)
    .maybeSingle();
  if (cityError) throw cityError;
  if (!city) return null;

  const { data, error } = await supabase
    .from("session")
    .select(
      "starts_at, ends_at, venue_text, venue(name, municipality), event!inner(id, title, status, format(name), category(name))",
    )
    .eq("event.city_id", city.id)
    .or(sessionNotOverAt(clock.now()))
    .order("starts_at")
    .overrideTypes<SessionRow[], { merge: false }>();
  if (error) throw error;

  return {
    city: { slug: city.slug, name: city.name, timeZone: city.time_zone },
    sessions: data.map((row) => ({
      start: new Date(row.starts_at),
      end: row.ends_at ? new Date(row.ends_at) : null,
      venue: row.venue ?? { name: row.venue_text ?? "", municipality: null },
      event: {
        id: row.event.id,
        title: row.event.title,
        status: row.event.status,
        format: row.event.format.name,
        categories: row.event.category.map((category) => category.name).sort((a, b) => a.localeCompare(b, "pt-BR")),
      },
    })),
  };
}

// Without an end time, the Session is over once it starts.
function sessionNotOverAt(instant: Date): string {
  const iso = instant.toISOString();
  return `ends_at.gte.${iso},and(ends_at.is.null,starts_at.gte.${iso})`;
}
