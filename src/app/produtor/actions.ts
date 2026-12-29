"use server";

import { redirect } from "next/navigation";
import { readProducer } from "@/app/curadoria/produtores/read-producer";
import type { ProducerFormState } from "@/app/producer-form";
import { userSupabase } from "@/lib/session";
import { InvalidProducer, ProducerNotFound, updateProducer } from "@/use-cases/producers";

export async function saveOwnProducer(id: number, _: ProducerFormState, form: FormData): Promise<ProducerFormState> {
  try {
    await updateProducer({ supabase: await userSupabase(), id, input: readProducer(form) });
  } catch (error) {
    if (error instanceof InvalidProducer || error instanceof ProducerNotFound) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível salvar a página." };
  }
  redirect("/produtor?salvo=1");
}
