import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getMember, type Member } from "@/use-cases/members";
import { listOwnProducers } from "@/use-cases/producer-accounts";
import type { Producer } from "@/use-cases/producers";

export function supabaseConfig(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set");
  }
  return { url, key };
}

/** Client with the signed-in member's session: permissions come from RLS. */
export async function userSupabase(): Promise<SupabaseClient> {
  // The Auth client reads the clock when validating the session.
  await connection();
  const cookieStore = await cookies();
  const { url, key } = supabaseConfig();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, options);
        } catch {
          // Server Components cannot write cookies; the Proxy has already refreshed the session.
        }
      },
    },
  });
}

export async function currentMember(): Promise<{ supabase: SupabaseClient; member: Member }> {
  const supabase = await userSupabase();
  const member = await getMember({ supabase });
  if (!member) redirect("/entrar?erro=sem-acesso");
  return { supabase, member };
}

/** The Producers whose pages the signed-in person takes care of: at least one. */
export async function currentProducers(): Promise<Producer[]> {
  const producers = await listOwnProducers({ supabase: await userSupabase() });
  if (producers.length === 0) redirect("/entrar?erro=sem-acesso");
  return producers;
}

export async function requestOrigin(): Promise<string> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";
  return `${protocol}://${host}`;
}
