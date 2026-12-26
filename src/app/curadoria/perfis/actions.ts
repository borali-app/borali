"use server";

import { revalidatePath } from "next/cache";
import { PermissionDenied } from "@/use-cases/create-event";
import {
  registerSourceProfile,
  changeProfileState,
  InvalidProfile,
  type ProfileState,
} from "@/use-cases/source-profiles";
import { userSupabase } from "@/lib/session";

export type RegistrationState = { error?: string; registered?: string };

export async function register(_: RegistrationState, form: FormData): Promise<RegistrationState> {
  const username = String(form.get("username") ?? "");
  try {
    await registerSourceProfile({
      supabase: await userSupabase(),
      city: String(form.get("city") ?? ""),
      username,
      state: form.get("state") === "declined" ? "declined" : "authorized",
    });
  } catch (error) {
    if (error instanceof InvalidProfile || error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível cadastrar o Perfil-fonte." };
  }
  revalidatePath("/curadoria/perfis");
  return { registered: username.trim().replace(/^@/, "") };
}

export async function changeState(id: number, state: ProfileState): Promise<void> {
  try {
    await changeProfileState({ supabase: await userSupabase(), id, state });
  } catch (error) {
    if (!(error instanceof InvalidProfile)) throw error;
  }
  revalidatePath("/curadoria/perfis");
}
