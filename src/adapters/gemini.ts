import { z } from "zod";
import { ExtractionFailed, extractionSchema, type DraftExtractor, type ExtractionFailure } from "@/use-cases/extract-drafts";

const MODEL = "gemini-3.5-flash-lite";

/** A big carousel takes long, but the function that waits for it has 300 s. */
const TIMEOUT = 180_000;

function failureReason(status: number, message: string): ExtractionFailure {
  if (status === 402) return "no-credit";
  if (status === 429) return "rate-limited";
  if (status === 401 || status === 403 || status === 404 || /api key/i.test(message)) return "misconfigured";
  return status >= 500 ? "unavailable" : "invalid";
}

/** Extracts Drafts from the images + caption with Gemini Flash-Lite (ADR 0005). Validation lives in the use case. */
export function geminiExtractor(key = process.env.GEMINI_API_KEY, model = MODEL): DraftExtractor {
  return {
    async extract({ images, caption, today, timeZone, formats, categories }) {
      if (!key) throw new ExtractionFailed("misconfigured", "GEMINI_API_KEY is not set.");
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          signal: AbortSignal.timeout(TIMEOUT),
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: instructions({ today, timeZone, formats, categories }) }] },
            contents: [
              {
                role: "user",
                parts: [
                  ...images.flatMap((image, index) => [
                    { text: `Image ${index + 1} of ${images.length}:` },
                    { inlineData: { mimeType: image.type, data: Buffer.from(image.bytes).toString("base64") } },
                  ]),
                  { text: `Post caption:\n${caption || "(no caption)"}` },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              responseJsonSchema: z.toJSONSchema(extractionSchema, { target: "draft-2020-12" }),
            },
          }),
        },
      );
      if (!response.ok) {
        const message = (await response.text()).slice(0, 300);
        throw new ExtractionFailed(
          failureReason(response.status, message),
          `Gemini responded ${response.status}: ${message}`,
        );
      }
      const body = (await response.json()) as {
        candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[];
      };
      if (body.candidates?.[0]?.finishReason === "MAX_TOKENS") {
        throw new ExtractionFailed("too-long", `Gemini cut the answer off, with ${images.length} images`);
      }
      const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    },
  };
}

function instructions({
  today,
  timeZone,
  formats,
  categories,
}: {
  today: string;
  timeZone: string;
  formats: string[];
  categories: string[];
}): string {
  return `You read Instagram posts (one or more images + caption) from a Brazilian cultural agenda and extract the announced events.
Today is ${today}, in the ${timeZone} time zone. Dates without a year are the next occurrence from today on.

Rules:
- Several images are the slides of one carousel: read all of them. The first is often just a cover, and the events come in the next ones.
- An event may appear in more than one slide or also in the caption: gather it all in a single item, without repeating the event.
- image: number of the image that best announces that event, preferring its own slide over a cover or a list.
- Return one item in "drafts" for each distinct event. An event with several dates at the same venue is a single item, with several sessions.
- If the post does not announce a cultural event with a date (it is an ad, a photo, a notice, a recap), return "drafts": [].
- sessions: start and end as YYYY-MM-DDTHH:MM, in local time. If no time is given, use 00:00. end is null if not informed. If the post gives only the first and last days, without times, both are at 00:00: "de 26/12 a 24/01" ends on 24/01 at 00:00.
- format: one of these or null: ${formats.join(", ")}.
- categories: zero or more of these: ${categories.join(", ")}.
- venue: name of the place as it appears in the post, with the address if there is one; null if not informed.
- title: as it appears in the post, in its original language.
- description: short summary in Brazilian Portuguese, without making up information. When the price depends on something (who pays, half price, batch, arrival time, buying in advance), end it with those conditions as in the post, e.g. "Mulheres: R$ 10 até as 21h."
- isFree: true only if the post says entry is free, false if it gives a ticket price or a ticket sale; ignore any cover charge (couvert). null if not informed.
- priceMin and priceMax: lowest and highest ticket prices in reais, as numbers. Look for them in every image and in the caption, small print included. A price that only applies to some people or up to some time counts too: "Mulheres: R$ 10 até as 21h" is priceMin 10. "R$ 30 (meia) / R$ 60 (inteira)" is priceMin 30 and priceMax 60. With a single price, priceMax is null. Never leave out a price written in the post. coverCharge: the cover charge (couvert artístico), never mixed with the ticket price.
- ticketUrl: link to buy or reserve tickets, only if a full URL is written in the post.
- lineup: attractions in order of performance, each with its time as HH:MM ("20h" is 20:00, "20h30" is 20:30). Give every time written in the post, also for the first attraction, even when it is the same as the start of the session: "15h Ana, 19h Bia" is 15:00 Ana and 19:00 Bia. Use null only for an attraction without a time of its own; do not guess. lineup is null if the post does not list more than one attraction.
- contact: phone, WhatsApp or e-mail for information, as written in the post.
- ageRating, kidsArea, parking, accessibility and socials: use null when the post says nothing about them. socials are links or @ of mentioned profiles.
- Do not make up data that is not in the images or in the caption.`;
}

/** Spaces out the calls to fit the free plan's per-minute limit. */
export function withInterval(extractor: DraftExtractor, intervalMs: number): DraftExtractor {
  let next = 0;
  return {
    async extract(input) {
      const wait = next - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      next = Date.now() + intervalMs;
      return extractor.extract(input);
    },
  };
}
