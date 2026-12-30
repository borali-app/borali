import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { serverSupabase } from "@/lib/server-supabase";
import { getMonthlyReminder } from "@/use-cases/monthly-reminders";
import { setReminder } from "./actions";

export const metadata: Metadata = { title: "Lembrete mensal", robots: { index: false } };

type Props = PageProps<"/lembretes/desligar">;

export default function MonthlyReminder({ searchParams }: Props) {
  return (
    <main>
      <h1>Lembrete mensal</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Choice searchParams={searchParams} />
      </Suspense>
      <p>
        <Link href="/">Ir para a agenda</Link>
      </p>
    </main>
  );
}

/** Opening the link changes nothing: mail filters open links on their own. */
async function Choice({ searchParams }: Pick<Props, "searchParams">) {
  const { codigo: token } = await searchParams;
  const reminder = typeof token === "string" ? await getMonthlyReminder({ supabase: serverSupabase(), token }) : null;
  if (!reminder || typeof token !== "string") {
    return <p>Este link não vale mais. Abra o do último e-mail que você recebeu.</p>;
  }
  return (
    <form action={setReminder.bind(null, token, !reminder.isOn)} className="form">
      <p role="status">
        {reminder.isOn
          ? "Você recebe um e-mail por mês, com o convite para enviar a sua programação."
          : "O lembrete mensal está desligado. Você continua com acesso à sua página."}
      </p>
      <button type="submit">{reminder.isOn ? "Desligar lembrete mensal" : "Ligar de novo"}</button>
    </form>
  );
}
