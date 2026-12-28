import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listMembers } from "@/use-cases/members";
import { currentMember } from "@/lib/session";
import { InviteForm } from "./invite-form";
import { RemoveButton } from "./remove-button";

export const metadata: Metadata = {
  title: "Curadores",
  robots: { index: false },
};

export default function Members() {
  return (
    <main>
      <h1>Curadores e Admins</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Invites />
      </Suspense>
    </main>
  );
}

async function Invites() {
  const { supabase, member } = await currentMember();
  if (member.role !== "admin") notFound();
  const members = await listMembers({ supabase });

  return (
    <>
      <h2>Convidar</h2>
      <p>Para mudar as Cidades de alguém, convide o mesmo e-mail de novo.</p>
      <InviteForm cities={member.cities} />
      <h2>Convidados</h2>
      <ul>
        {members.map((invited) => (
          <li key={invited.email}>
            {invited.email}: {invited.role === "admin" ? "Admin" : "Curador"}
            {invited.cities.length > 0 && ` em ${invited.cities.map((city) => city.name).join(", ")}`}{" "}
            {invited.email !== member.email && <RemoveButton email={invited.email} />}
          </li>
        ))}
      </ul>
    </>
  );
}
