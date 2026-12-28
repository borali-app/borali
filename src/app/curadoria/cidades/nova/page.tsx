import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { currentMember } from "@/lib/session";
import { brazilianTimeZones } from "@/use-cases/cities";
import { CityForm } from "../city-form";

export const metadata: Metadata = { title: "Criar Cidade", robots: { index: false } };

export default function NewCity() {
  return (
    <main>
      <h1>Criar Cidade</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Form />
      </Suspense>
    </main>
  );
}

async function Form() {
  const { member } = await currentMember();
  if (member.role !== "admin") notFound();
  return <CityForm city={null} timeZones={brazilianTimeZones} />;
}
