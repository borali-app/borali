import type { SupabaseClient } from "@supabase/supabase-js";
import type { Clock } from "@/lib/clock";
import { wallTimeInZone } from "@/lib/time-zone";
import { EventNotFound } from "./event-not-found";

/** "monthly_weekday" is the 2nd Thursday of each month; "monthly_day", the 12th. */
export const frequencies = ["weekly", "biweekly", "monthly_weekday", "monthly_day"] as const;
export type Frequency = (typeof frequencies)[number];

/** Times are the City's wall clock. The first date gives the weekday or the day of the month. */
export type RecurrenceRule = {
  frequency: Frequency;
  /** First Session: "2026-12-10T20:00". */
  start: string;
  end: string | null;
  /** Last day, inclusive: "2027-03-31". */
  until: string | null;
};

export type Recurrence = {
  frequency: Frequency;
  startDay: string;
  startTime: string;
  endTime: string | null;
  until: string | null;
  isPaused: boolean;
};

export type RecurrenceRow = {
  frequency: Frequency;
  start_day: string;
  start_time: string;
  end_time: string | null;
  until: string | null;
  paused: boolean;
};

export const toRecurrence = (row: RecurrenceRow): Recurrence => ({
  frequency: row.frequency,
  startDay: row.start_day,
  startTime: row.start_time.slice(0, 5),
  endTime: row.end_time && row.end_time.slice(0, 5),
  until: row.until,
  isPaused: row.paused,
});

export type RecurrenceChanges = { rule: RecurrenceRule } | { paused: boolean } | { end: "today" };

export class InvalidRecurrence extends Error {}

export const SESSION_TOO_LONG = "Para se repetir, a Sessão precisa durar no máximo 24 horas.";

export function isTooLongToRepeat({ start, end }: { start: string; end?: string | null }): boolean {
  return !!end && Date.parse(`${end}Z`) - Date.parse(`${start}Z`) > 24 * 60 * 60 * 1000;
}

export function recurrencePayload({ frequency, start, end, until }: RecurrenceRule) {
  return {
    frequency,
    start_day: start.slice(0, 10),
    start_time: start.slice(11, 16),
    end_time: end && end.slice(11, 16),
    until,
  };
}

function validate({ start, end, until }: RecurrenceRule) {
  const wallTime = /^2\d{3}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  const isDate = (value: string) => wallTime.test(value) && !Number.isNaN(Date.parse(`${value}Z`));
  if (!isDate(start)) throw new InvalidRecurrence("Informe a data e o horário da primeira Sessão.");
  if (end && !(isDate(end) && end > start)) throw new InvalidRecurrence("O fim da Sessão precisa ser depois do início.");
  if (isTooLongToRepeat({ start, end })) throw new InvalidRecurrence(SESSION_TOO_LONG);
  if (until && !(isDate(`${until}T00:00`) && until >= start.slice(0, 10))) {
    throw new InvalidRecurrence("O fim da Recorrência precisa ser depois da primeira Sessão.");
  }
}

/**
 * Creates or changes the Recurrence of a published Event. Past Sessions stay; the next ones follow the rule, and
 * pausing or ending takes them away. The database records it when dates go away.
 */
export async function changeRecurrence({
  supabase,
  clock,
  id,
  changes,
}: {
  supabase: SupabaseClient;
  clock: Clock;
  id: number;
  changes: RecurrenceChanges;
}): Promise<void> {
  if ("rule" in changes) validate(changes.rule);
  const { data: event, error: eventError } = await supabase
    .from("event")
    .select("city!inner(time_zone), recurrence(start_day, until)")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<{ city: { time_zone: string }; recurrence: { start_day: string; until: string | null } | null }, { merge: false }>();
  if (eventError) throw eventError;
  if (!event) throw new EventNotFound();

  let payload: object;
  if ("rule" in changes) payload = recurrencePayload(changes.rule);
  else if (!event.recurrence) throw new InvalidRecurrence("Este Evento não se repete.");
  else if ("paused" in changes) payload = { paused: changes.paused };
  else {
    const today = wallTimeInZone(clock.now(), event.city.time_zone).slice(0, 10);
    if (today < event.recurrence.start_day) {
      throw new InvalidRecurrence("A Recorrência ainda não começou. Pause-a ou retire o Evento do ar.");
    }
    // Already over: moving the end to today would reopen it.
    if (event.recurrence.until && event.recurrence.until <= today) return;
    payload = { until: today };
  }

  const { error } = await supabase.rpc("set_recurrence", {
    target_event: id,
    changes: payload,
    at: clock.now().toISOString(),
  });
  if (error) throw error;
}

const BATCH = 200;

/** The daily job: creates the Sessions that entered the window. Runs with the secret key, from the cron. */
export async function generateRecurringSessions({
  supabase,
  clock,
}: {
  supabase: SupabaseClient;
  clock: Clock;
}): Promise<{ created: number; failures: number }> {
  const at = clock.now().toISOString();
  // A day of slack, since each City has its own time zone.
  const yesterday = new Date(clock.now().getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let created = 0;
  let failures = 0;
  let last = 0;
  while (true) {
    const { data, error } = await supabase
      .from("recurrence")
      .select("event_id, event!inner(status)")
      .eq("paused", false)
      // A postponed or cancelled Event gets no new dates; confirmed again, it catches up.
      .eq("event.status", "confirmed")
      .or(`until.is.null,until.gte.${yesterday}`)
      .gt("event_id", last)
      .order("event_id")
      .limit(BATCH);
    if (error) throw error;
    for (const { event_id } of data) {
      const { data: count, error } = await supabase.rpc("generate_sessions", { target_event: event_id, at });
      if (error) {
        failures++;
        console.error(`Generating the Sessions of Event ${event_id} failed`, error);
      } else created += count;
    }
    if (data.length < BATCH) return { created, failures };
    last = data.at(-1)!.event_id;
  }
}
