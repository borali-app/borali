import { getEvent, upcomingSessions } from "@/use-cases/get-event";
import { icsFile } from "@/lib/calendar";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

/** The Event's next Session as a calendar file. */
export async function GET(request: Request, { params }: RouteContext<"/[city]/eventos/[id]/agenda.ics">) {
  const { city, id } = await params;
  const event = /^\d+$/.test(id) ? await getEvent({ supabase: serverSupabase(), city, id: Number(id) }) : null;
  const now = systemClock.now();
  const session = event?.status === "confirmed" ? upcomingSessions(event, now)[0] : undefined;
  if (!event || !session) return new Response("Este Evento não tem próxima Sessão.", { status: 404 });

  const url = new URL(`/${city}/eventos/${id}`, request.url).href;
  return new Response(icsFile(event, session, url, now), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="evento-${id}.ics"`,
    },
  });
}
