import type { ExtractionFailure } from "@/use-cases/extract-drafts";

const messages: Record<ExtractionFailure, string> = {
  "no-credit": "O saldo do Gemini acabou. Nenhuma extração funciona até isso ser resolvido no Google AI Studio.",
  "rate-limited": "O limite de uso do Gemini foi atingido. Tente de novo mais tarde.",
  unavailable: "O Gemini não respondeu. Tente de novo em alguns minutos.",
  misconfigured: "A chave do Gemini não está configurada ou foi recusada. Avise quem administra o Borali.",
  "too-long": "O post tem eventos demais, e a resposta do Gemini veio cortada.",
  invalid: "O Gemini recusou o post ou deu uma resposta que o Borali não conseguiu ler. Tente de novo.",
};

/** The reason may come from the URL. */
export const extractionFailureMessage = (reason: unknown): string =>
  typeof reason === "string" && Object.hasOwn(messages, reason)
    ? messages[reason as ExtractionFailure]
    : "Algo não funcionou.";
