import type { ProducerInput } from "@/use-cases/producers";
import { readLines } from "../eventos/read-event";

export const readProducer = (form: FormData): ProducerInput => ({
  name: String(form.get("name") ?? ""),
  company: String(form.get("company") ?? ""),
  socials: readLines(form, "socials"),
});
