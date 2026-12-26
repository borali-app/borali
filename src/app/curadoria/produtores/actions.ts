"use server";

import { redirect } from "next/navigation";
import { InvalidProducer, ProducerNotFound, updateProducer } from "@/use-cases/producers";
import { userSupabase } from "@/lib/session";
import { readLines } from "../eventos/read-event";

export type ProducerFormState = { error?: string };

export async function saveProducer(id: number, _: ProducerFormState, form: FormData): Promise<ProducerFormState> {
  let city: string;
  try {
    ({ city } = await updateProducer({
      supabase: await userSupabase(),
      id,
      input: {
        name: String(form.get("name") ?? ""),
        company: String(form.get("company") ?? ""),
        socials: readLines(form, "socials"),
      },
    }));
  } catch (error) {
    if (error instanceof InvalidProducer || error instanceof ProducerNotFound) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível salvar o Produtor cultural." };
  }
  redirect(`/curadoria/produtores?cidade=${city}&salvo=1`);
}
