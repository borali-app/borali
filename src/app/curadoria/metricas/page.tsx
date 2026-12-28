import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { systemClock } from "@/lib/clock";
import { formatDate, formatDuration } from "@/lib/format";
import { currentMember } from "@/lib/session";
import { getProductMetrics } from "@/use-cases/product-metrics";

export const metadata: Metadata = {
  title: "Métricas",
  robots: { index: false },
};

export default function Metrics() {
  return (
    <main>
      <h1>Métricas</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Cities />
      </Suspense>
      <h2>Visitas e instalações do app</h2>
      <p>
        Ficam no painel do <a href="https://cloud.umami.is">Umami</a>. Cada instalação aparece em Events, com o nome{" "}
        <code>install</code>, na primeira vez que o app é aberto pela tela inicial.
      </p>
    </main>
  );
}

async function Cities() {
  const { supabase, member } = await currentMember();
  if (member.role !== "admin") notFound();
  const cities = await getProductMetrics({ supabase, clock: systemClock });

  return cities.map((city) => (
    <section key={city.slug} aria-label={city.name}>
      <h2>{city.name}</h2>
      <dl>
        <dt>Do post à publicação, em média</dt>
        <dd>
          {city.hoursToPublish === null
            ? "Nenhum Evento publicado a partir de um post nas últimas 8 semanas"
            : `${formatDuration(city.hoursToPublish)} (${city.eventsFromPosts} ${city.eventsFromPosts === 1 ? "Evento" : "Eventos"} nas últimas 8 semanas)`}
        </dd>
        <dt>Inscrições de push ativas</dt>
        <dd>{city.activeSubscriptions}</dd>
      </dl>
      <table>
        <caption>Eventos publicados por semana</caption>
        <thead>
          <tr>
            <th scope="col">Semana de</th>
            <th scope="col">Eventos</th>
          </tr>
        </thead>
        <tbody>
          {city.weeks.map((week) => (
            <tr key={week.start}>
              {/* Only a date: any fixed zone shows it as it is. */}
              <th scope="row">{formatDate(new Date(`${week.start}T12:00:00Z`), "UTC")}</th>
              <td>{week.publishedEvents}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  ));
}
