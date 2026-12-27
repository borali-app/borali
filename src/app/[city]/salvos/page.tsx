import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getFollowOptions } from "@/use-cases/saved-events";
import { serverSupabase } from "@/lib/server-supabase";
import { vapidKeys } from "@/lib/vapid";
import { PushSync } from "../push-sync";
import { FollowedCategories } from "./followed-categories";
import { Notifications } from "./notifications";
import { SavedEvents } from "./saved-events";

type Props = PageProps<"/[city]/salvos">;

export const metadata: Metadata = { title: "Salvos", robots: { index: false } };

export default function Saved({ params }: Props) {
  return (
    <main>
      <Suspense fallback={<p>Carregando…</p>}>
        <Device params={params} />
      </Suspense>
    </main>
  );
}

async function Device({ params }: Pick<Props, "params">) {
  await connection();
  const options = await getFollowOptions({ supabase: serverSupabase(), city: (await params).city });
  if (!options) notFound();
  const { city, categories } = options;
  const vapidKey = vapidKeys()?.publicKey;
  const push = { city: city.slug, vapidKey };

  return (
    <>
      <p>
        <Link href={`/${city.slug}`}>Agenda de {city.name}</Link>
      </p>
      <h1>Salvos</h1>
      <p>Tudo fica neste aparelho, sem conta. Com as notificações ativadas, o Borali guarda uma cópia para avisar você.</p>
      <h2>Eventos salvos</h2>
      <SavedEvents push={push} />
      <h2>Categorias</h2>
      <FollowedCategories categories={categories} push={push} />
      {vapidKey && (
        <>
          <h2>Notificações</h2>
          <Notifications city={city.slug} vapidKey={vapidKey} />
        </>
      )}
      <PushSync city={city.slug} />
    </>
  );
}
