import type { SupabaseClient } from "@supabase/supabase-js";
import type { Relogio } from "@/lib/relogio";

export type Batimento = {
  registradoEm: Date;
};

export async function registrarBatimento({
  supabase,
  relogio,
}: {
  supabase: SupabaseClient;
  relogio: Relogio;
}): Promise<Batimento> {
  const { data, error } = await supabase
    .from("batimento")
    .insert({ registrado_em: relogio.agora().toISOString() })
    .select("registrado_em")
    .single();
  if (error) throw error;
  return { registradoEm: new Date(data.registrado_em) };
}
