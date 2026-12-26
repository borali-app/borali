import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listSourceProfiles, type ProfileState } from "@/use-cases/source-profiles";
import { formatDateTime } from "@/lib/format";
import { currentMember } from "@/lib/session";
import { changeState } from "./actions";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = {
  title: "Perfis-fonte",
  robots: { index: false },
};

const stateLabels: Record<ProfileState, string> = {
  authorized: "coleta ativa",
  paused: "pausado",
  declined: "recusou",
};

export default function SourceProfiles({ searchParams }: PageProps<"/curadoria/perfis">) {
  return (
    <main>
      <h1>Perfis-fonte</h1>
      <p>Perfis do Instagram que autorizaram a coleta diária. Quem recusou nunca é coletado.</p>
      <Suspense fallback={<p>Carregando…</p>}>
        <Profiles searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Profiles({ searchParams }: Pick<PageProps<"/curadoria/perfis">, "searchParams">) {
  const { supabase, member } = await currentMember();
  const query = await searchParams;
  const city = member.cities.find((c) => c.slug === query.cidade) ?? member.cities[0];
  if (!city) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;
  const profiles = await listSourceProfiles({ supabase, city: city.slug });

  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · {city.name}
      </p>
      <ProfileForm city={city.slug} />

      <h2>Cadastrados ({profiles.length})</h2>
      {profiles.length === 0 ? (
        <p>Nenhum Perfil-fonte cadastrado.</p>
      ) : (
        <ul>
          {profiles.map((profile) => (
            <li key={profile.id}>
              <a href={`https://www.instagram.com/${profile.username}/`}>@{profile.username}</a> ·{" "}
              {stateLabels[profile.state]}
              {profile.collectedAt &&
                ` · última coleta em ${formatDateTime(new Date(profile.collectedAt), city.timeZone)}`}
              {profile.state === "authorized" && profile.failure && (
                <p role="alert">
                  Falhou em {formatDateTime(new Date(profile.failedAt!), city.timeZone)}: {profile.failure}
                </p>
              )}
              {profile.state === "authorized" && (
                <form action={changeState.bind(null, profile.id, "paused")} className="inline">
                  <button type="submit">Pausar</button>
                </form>
              )}
              {profile.state !== "authorized" && (
                <form action={changeState.bind(null, profile.id, "authorized")} className="inline">
                  <button type="submit">{profile.state === "paused" ? "Retomar" : "Autorizou"}</button>
                </form>
              )}
              {profile.state !== "declined" && (
                <form action={changeState.bind(null, profile.id, "declined")} className="inline">
                  <button type="submit">Recusou</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
