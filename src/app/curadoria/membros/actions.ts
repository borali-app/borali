"use server";

import { revalidatePath } from "next/cache";
import { PermissionDenied } from "@/use-cases/create-event";
import { inviteMember, OwnAccess, removeMember, type Role } from "@/use-cases/members";
import { userSupabase } from "@/lib/session";

export type InviteState = { error?: string; invited?: string };

export async function invite(_: InviteState, form: FormData): Promise<InviteState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = form.get("role") === "admin" ? "admin" : ("curator" satisfies Role);
  if (!email) return { error: "Informe o e-mail." };
  try {
    await inviteMember({
      supabase: await userSupabase(),
      invite: { email, role, cities: form.getAll("city").map(String) },
    });
  } catch (error) {
    if (error instanceof PermissionDenied) return { error: "Só Admins convidam, e ninguém muda o próprio papel." };
    console.error(error);
    return { error: "Não foi possível convidar." };
  }
  revalidatePath("/curadoria/membros");
  return { invited: email };
}

export async function remove(email: string): Promise<{ error?: string }> {
  try {
    await removeMember({ supabase: await userSupabase(), email: String(email) });
  } catch (error) {
    if (error instanceof OwnAccess || error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível remover o acesso." };
  }
  revalidatePath("/curadoria/membros");
  return {};
}
