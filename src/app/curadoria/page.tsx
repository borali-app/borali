import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/entrar/actions";
import { listOwnProducers } from "@/use-cases/producer-accounts";
import { countPageRequests } from "@/use-cases/page-requests";
import { failingProfiles } from "@/use-cases/source-profiles";
import { currentMember } from "@/lib/session";

export const metadata: Metadata = {
  title: "Curadoria",
  robots: { index: false },
};

export default function Curation() {
  return (
    <main>
      <h1>Curadoria</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

async function Dashboard() {
  const { supabase, member } = await currentMember();
  const [failures, ownPages, requests] = await Promise.all([
    failingProfiles({ supabase }),
    listOwnProducers({ supabase }),
    countPageRequests({ supabase }),
  ]);
  return (
    <>
      <p>
        Você entrou como {member.email} ({member.role === "admin" ? "Admin" : "Curador"}).
      </p>
      <form action={signOut}>
        <button type="submit">Sair</button>
      </form>
      {failures.length > 0 && (
        <section role="alert" aria-label="Falhas na coleta">
          <h2>Falhas na coleta</h2>
          <ul>
            {failures.map((failure) => (
              <li key={`${failure.city}/${failure.username}`}>
                <Link href={`/curadoria/perfis?cidade=${failure.city}`}>@{failure.username}</Link>: {failure.failure}
              </li>
            ))}
          </ul>
        </section>
      )}
      {ownPages.length > 0 && (
        <p>
          <Link href="/produtor">Suas páginas de Produtor cultural</Link>
        </p>
      )}
      <h2>Suas Cidades</h2>
      {member.cities.length === 0 ? (
        <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>
      ) : (
        <ul>
          {member.cities.map((city) => (
            <li key={city.slug}>
              {city.name}: <Link href={`/${city.slug}`}>ver agenda</Link> ·{" "}
              <Link href={`/curadoria/eventos/novo?cidade=${city.slug}`}>criar Evento</Link> ·{" "}
              <Link href={`/curadoria/eventos?cidade=${city.slug}`}>editar Eventos</Link> ·{" "}
              <Link href={`/curadoria/posts/novo?cidade=${city.slug}`}>colar link de post</Link> ·{" "}
              <Link href={`/curadoria/revisao?cidade=${city.slug}`}>Revisão</Link> ·{" "}
              <Link href={`/curadoria/perfis?cidade=${city.slug}`}>Perfis-fonte</Link> ·{" "}
              <Link href={`/curadoria/locais?cidade=${city.slug}`}>Locais</Link> ·{" "}
              <Link href={`/curadoria/produtores?cidade=${city.slug}`}>Produtores</Link>
              {requests.has(city.slug) && (
                <>
                  {" "}
                  (
                  <Link href={`/curadoria/produtores/pedidos?cidade=${city.slug}`}>
                    pedidos de página: {requests.get(city.slug)}
                  </Link>
                  )
                </>
              )}{" "}
              ·{" "}
              <Link href={`/curadoria/arquivo?cidade=${city.slug}`}>Arquivo</Link>
            </li>
          ))}
        </ul>
      )}
      {member.role === "admin" && (
        <p>
          <Link href="/curadoria/membros">Convidar Curadores</Link> · <Link href="/curadoria/cidades">Cidades</Link> ·{" "}
          <Link href="/curadoria/categorias">Categorias e Formatos</Link> · <Link href="/curadoria/metricas">Métricas</Link> ·{" "}
          <Link href="/curadoria/tema">Tema visual</Link>
        </p>
      )}
    </>
  );
}
