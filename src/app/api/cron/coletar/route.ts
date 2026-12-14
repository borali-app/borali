import { armazemSupabase } from "@/adaptadores/armazem-supabase";
import { comIntervalo, extratorGemini } from "@/adaptadores/gemini";
import { instagramMeta } from "@/adaptadores/instagram-meta";
import { coletarPosts, extrairPendentes } from "@/casos-de-uso/coleta";
import { relogioDoSistema } from "@/lib/relogio";
import { supabaseServidor } from "@/lib/supabase-servidor";

// Limite do plano Hobby; a extração para antes, com folga, e o resto fica para amanhã.
export const maxDuration = 300;
const PRAZO_DA_EXTRACAO_MS = 240_000;
const INTERVALO_ENTRE_EXTRACOES_MS = 6_000;

export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return new Response("Não autorizado", { status: 401 });
  }

  const inicio = relogioDoSistema.agora();
  const supabase = supabaseServidor();
  const armazem = armazemSupabase(supabase);
  const instagram = instagramMeta();
  const extrator = comIntervalo(extratorGemini(), INTERVALO_ENTRE_EXTRACOES_MS);
  const { data: cidades, error } = await supabase.from("cidade").select("slug").order("id");
  if (error) throw error;

  const resultado: Record<string, object> = {};
  for (const { slug } of cidades) {
    const coleta = instagram
      ? await coletarPosts({ supabase, armazem, instagram, relogio: relogioDoSistema, cidade: slug })
      : null;
    resultado[slug] = { coleta, extracao: null };
  }
  // Extrai depois de coletar todas as Cidades, para nenhuma ficar sem coleta por falta de tempo.
  const ate = new Date(inicio.getTime() + PRAZO_DA_EXTRACAO_MS);
  for (const { slug } of cidades) {
    const extracao = await extrairPendentes({ supabase, armazem, extrator, relogio: relogioDoSistema, cidade: slug, ate });
    resultado[slug] = { ...resultado[slug], extracao };
  }
  return Response.json(resultado);
}
