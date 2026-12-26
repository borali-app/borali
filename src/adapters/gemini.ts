import { z } from "zod";
import { extractionSchema, type DraftExtractor } from "@/use-cases/extract-drafts";

const MODEL = "gemini-3.5-flash-lite";

export class ExtractorUnavailable extends Error {}

/** Extracts Drafts from flyer + caption with Gemini Flash-Lite (ADR 0005). Validation lives in the use case. */
export function geminiExtractor(key = process.env.GEMINI_API_KEY, model = MODEL): DraftExtractor {
  return {
    async extract({ image, caption, today, timeZone, formats, categories }) {
      if (!key) throw new ExtractorUnavailable("GEMINI_API_KEY is not set.");
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: instructions({ today, timeZone, formats, categories }) }] },
            contents: [
              {
                role: "user",
                parts: [
                  { inlineData: { mimeType: image.type, data: Buffer.from(image.bytes).toString("base64") } },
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
        throw new ExtractorUnavailable(`Gemini responded ${response.status}: ${(await response.text()).slice(0, 300)}`);
      }
      const body = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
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
  return `You read Instagram posts (flyer + caption) from a Brazilian cultural agenda and extract the announced events.
Today is ${today}, in the ${timeZone} time zone. Dates without a year are the next occurrence from today on.

Rules:
- Return one item in "drafts" for each distinct event. An event with several dates at the same venue is a single item, with several sessions.
- If the post does not announce a cultural event with a date (it is an ad, a photo, a notice, a recap), return "drafts": [].
- sessions: start and end as YYYY-MM-DDTHH:MM, in local time. If no time is given, use 00:00. end is null if not informed.
- format: one of these or null: ${formats.join(", ")}.
- categories: zero or more of these: ${categories.join(", ")}.
- venue: name of the place as it appears in the post, with the address if there is one; null if not informed.
- title: as it appears in the post, in its original language.
- description: short summary in Brazilian Portuguese, without making up information.
- isFree: true only if the post says entry is free, false if it gives a ticket price or a ticket sale; ignore any cover charge (couvert). null if not informed.
- ageRating, kidsArea, accessibility and socials: use null when the post says nothing about them. socials are links or @ of mentioned profiles.
- Do not make up data that is not in the flyer or in the caption.`;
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
