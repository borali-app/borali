"use server";

import { refresh } from "next/cache";
import { userSupabase } from "@/lib/session";
import { PermissionDenied } from "@/use-cases/create-event";
import { addTerm, InvalidTerm, removeTerm, renameTerm, type Vocabulary } from "@/use-cases/vocabulary";

export type TermState = { error?: string };

async function run(change: () => Promise<void>): Promise<TermState> {
  try {
    await change();
  } catch (error) {
    if (error instanceof InvalidTerm || error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível salvar." };
  }
  refresh();
  return {};
}

export async function add(list: Vocabulary, _: TermState, form: FormData): Promise<TermState> {
  return run(async () => addTerm({ supabase: await userSupabase(), list, name: String(form.get("name") ?? "") }));
}

export async function rename(list: Vocabulary, id: number, _: TermState, form: FormData): Promise<TermState> {
  return run(async () => renameTerm({ supabase: await userSupabase(), list, id, name: String(form.get("name") ?? "") }));
}

export async function remove(list: Vocabulary, id: number): Promise<TermState> {
  return run(async () => removeTerm({ supabase: await userSupabase(), list, id }));
}
