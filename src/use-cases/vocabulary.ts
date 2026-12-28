import type { SupabaseClient } from "@supabase/supabase-js";
import { PermissionDenied } from "./create-event";

/** The lists the Admin keeps: Categories and Formats, for every City, and the Regions of each one. */
export type Vocabulary = { kind: "category" } | { kind: "format" } | { kind: "region"; cityId: number };
export type Term = { id: number; name: string };

/** With a message for the Admin. */
export class InvalidTerm extends Error {}

const MAX_NAME_LENGTH = 60;
const RLS_DENIED = "42501";
const ALREADY_EXISTS = "23505";
const IN_USE = "23503";

export async function listTerms({ supabase, list }: { supabase: SupabaseClient; list: Vocabulary }): Promise<Term[]> {
  const query = supabase.from(tableOf(list)).select("id, name");
  const { data, error } = await (list.kind === "region" ? query.eq("city_id", list.cityId) : query).order("name");
  if (error) throw error;
  return data;
}

export async function addTerm({
  supabase,
  list,
  name,
}: {
  supabase: SupabaseClient;
  list: Vocabulary;
  name: string;
}): Promise<void> {
  const row = { name: validName(name), ...(list.kind === "region" && { city_id: list.cityId }) };
  const { error } = await supabase.from(tableOf(list)).insert(row);
  if (error) throw translate(error);
}

/** Events and Venues follow the new name. */
export async function renameTerm({
  supabase,
  list,
  id,
  name,
}: {
  supabase: SupabaseClient;
  list: Vocabulary;
  id: number;
  name: string;
}): Promise<void> {
  const { data, error } = await supabase
    .from(tableOf(list))
    .update({ name: validName(name) })
    .eq("id", id)
    .select("id");
  if (error) throw translate(error);
  if (data.length === 0) throw new PermissionDenied();
}

/** Only what no Event or Venue uses. */
export async function removeTerm({
  supabase,
  list,
  id,
}: {
  supabase: SupabaseClient;
  list: Vocabulary;
  id: number;
}): Promise<void> {
  const { data, error } = await supabase.from(tableOf(list)).delete().eq("id", id).select("id");
  if (error) throw translate(error);
  if (data.length === 0) throw new PermissionDenied();
}

/** `list` may come straight from the browser: only these tables are reachable. */
function tableOf({ kind }: Vocabulary): "category" | "format" | "region" {
  if (kind !== "category" && kind !== "format" && kind !== "region") throw new TypeError("Unknown list");
  return kind;
}

function validName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new InvalidTerm("Informe o nome.");
  if (trimmed.length > MAX_NAME_LENGTH) throw new InvalidTerm(`O nome pode ter até ${MAX_NAME_LENGTH} letras.`);
  return trimmed;
}

function translate(error: { code: string }): unknown {
  if (error.code === RLS_DENIED) return new PermissionDenied();
  if (error.code === ALREADY_EXISTS) return new InvalidTerm("Esse nome já está na lista.");
  if (error.code === IN_USE) return new InvalidTerm("Está em uso e não pode ser excluído. Você pode mudar o nome.");
  return error;
}
