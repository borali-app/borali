import { registrarBatimento } from "@/casos-de-uso/registrar-batimento";
import { relogioDoSistema } from "@/lib/relogio";
import { supabaseServidor } from "@/lib/supabase-servidor";

export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return new Response("Não autorizado", { status: 401 });
  }

  const batimento = await registrarBatimento({
    supabase: supabaseServidor(),
    relogio: relogioDoSistema,
  });
  return Response.json(batimento);
}
