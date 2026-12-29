"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { ProducerFormState } from "@/app/producer-form";
import { userSupabase } from "@/lib/session";
import { PermissionDenied } from "@/use-cases/create-event";
import { InvalidAccount, inviteProducerAccount, removeProducerAccount } from "@/use-cases/producer-accounts";
import { InvalidProducer, ProducerNotFound, setProducerVerified, updateProducer } from "@/use-cases/producers";
import { readProducer } from "./read-producer";

export async function saveProducer(id: number, _: ProducerFormState, form: FormData): Promise<ProducerFormState> {
  let city: string;
  try {
    ({ city } = await updateProducer({ supabase: await userSupabase(), id, input: readProducer(form) }));
  } catch (error) {
    if (error instanceof InvalidProducer || error instanceof ProducerNotFound) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível salvar o Produtor cultural." };
  }
  redirect(`/curadoria/produtores?cidade=${city}&salvo=1`);
}

export type AccountState = { error?: string; invited?: string };

export async function inviteAccount(producerId: number, _: AccountState, form: FormData): Promise<AccountState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  try {
    await inviteProducerAccount({ supabase: await userSupabase(), producerId, email });
  } catch (error) {
    if (error instanceof InvalidAccount || error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível convidar." };
  }
  refresh();
  return { invited: email };
}

export async function removeAccount(producerId: number, email: string): Promise<{ error?: string }> {
  try {
    await removeProducerAccount({ supabase: await userSupabase(), producerId, email: String(email) });
  } catch (error) {
    if (error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível remover o acesso." };
  }
  refresh();
  return {};
}

export async function verifyProducer(id: number, verified: boolean): Promise<{ error?: string }> {
  try {
    await setProducerVerified({ supabase: await userSupabase(), id, verified: verified === true });
  } catch (error) {
    if (error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível mudar a verificação." };
  }
  refresh();
  return {};
}
