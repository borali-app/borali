import { z } from "zod";
import { esquemaDaExtracao, type ExtratorDeRascunhos } from "@/casos-de-uso/extrair-rascunhos";

const MODELO = "gemini-3.5-flash-lite";

export class ExtratorIndisponivel extends Error {}

/** Extrai Rascunhos do flyer + legenda com o Gemini Flash-Lite (ADR 0005). A validação fica no caso de uso. */
export function extratorGemini(chave = process.env.GEMINI_API_KEY, modelo = MODELO): ExtratorDeRascunhos {
  return {
    async extrair({ imagem, legenda, hoje, fusoHorario, formatos, categorias }) {
      if (!chave) throw new ExtratorIndisponivel("GEMINI_API_KEY não está configurada.");
      const resposta = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: instrucoes({ hoje, fusoHorario, formatos, categorias }) }] },
            contents: [
              {
                role: "user",
                parts: [
                  { inlineData: { mimeType: imagem.tipo, data: Buffer.from(imagem.bytes).toString("base64") } },
                  { text: `Legenda do post:\n${legenda || "(sem legenda)"}` },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              responseJsonSchema: z.toJSONSchema(esquemaDaExtracao, { target: "draft-2020-12" }),
            },
          }),
        },
      );
      if (!resposta.ok) {
        throw new ExtratorIndisponivel(`Gemini respondeu ${resposta.status}: ${(await resposta.text()).slice(0, 300)}`);
      }
      const corpo = (await resposta.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const texto = corpo.candidates?.[0]?.content?.parts?.map((parte) => parte.text ?? "").join("") ?? "";
      try {
        return JSON.parse(texto);
      } catch {
        return texto;
      }
    },
  };
}

function instrucoes({
  hoje,
  fusoHorario,
  formatos,
  categorias,
}: {
  hoje: string;
  fusoHorario: string;
  formatos: string[];
  categorias: string[];
}): string {
  return `Você lê posts do Instagram (flyer + legenda) de uma agenda cultural e extrai os eventos anunciados.
Hoje é ${hoje}, no fuso ${fusoHorario}. Datas sem ano são a próxima ocorrência a partir de hoje.

Regras:
- Devolva um item em "rascunhos" para cada evento distinto. Um evento com várias datas no mesmo local é um item só, com várias sessoes.
- Se o post não anuncia evento cultural com data (é propaganda, foto, aviso, retrospectiva), devolva "rascunhos": [].
- sessoes: horários no formato AAAA-MM-DDTHH:MM, no horário local. Sem horário informado, use 00:00. fim é null se não informado.
- formato: um destes ou null: ${formatos.join(", ")}.
- categorias: zero ou mais destas: ${categorias.join(", ")}.
- local: nome do lugar como aparece no post, com endereço se houver; null se não informado.
- descricao: resumo curto em português, sem inventar informações.
- classificacaoIndicativa, espacoKids, acessibilidade e redes: use null quando o post não disser nada. redes são links ou @ de perfis citados.
- Não invente dados que não estão no flyer nem na legenda.`;
}

/** Espaça as chamadas para caber no limite por minuto do plano grátis. */
export function comIntervalo(extrator: ExtratorDeRascunhos, intervaloMs: number): ExtratorDeRascunhos {
  let proxima = 0;
  return {
    async extrair(entrada) {
      const espera = proxima - Date.now();
      if (espera > 0) await new Promise((resolve) => setTimeout(resolve, espera));
      proxima = Date.now() + intervaloMs;
      return extrator.extrair(entrada);
    },
  };
}
