import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { PermissionDenied } from "@/use-cases/create-event";
import { getMember } from "@/use-cases/members";
import { listOwnProducers } from "@/use-cases/producer-accounts";
import { enforceRateLimit, type LimitedAction } from "@/use-cases/rate-limit";
import { systemClock } from "./clock";
import { serverSupabase } from "./server-supabase";
import { userSupabase } from "./session";

/** Limits the action per signed-in member, and denies it to anyone else. */
export async function limitMember(action: LimitedAction): Promise<void> {
  const member = await getMember({ supabase: await userSupabase() });
  if (!member) throw new PermissionDenied();
  await limit(action, member.email);
}

/** Limits the action per account of a Producer, and denies it to anyone else. */
export async function limitProducerAccount(action: LimitedAction): Promise<void> {
  const supabase = await userSupabase();
  const [producers, { data }] = await Promise.all([listOwnProducers({ supabase }), supabase.auth.getClaims()]);
  const email = data?.claims.email?.toLowerCase();
  if (!email || producers.length === 0) throw new PermissionDenied("Sua conta não cuida de nenhuma página.");
  await limit(action, email);
}

/** Limits the action per IP. */
export async function limitVisitor(action: LimitedAction): Promise<void> {
  await limit(action, await clientIp());
}

function limit(action: LimitedAction, subject: string) {
  return enforceRateLimit({ supabase: serverSupabase(), clock: systemClock, action, subject: hash(subject) });
}

/** Vercel overwrites these headers, so a visitor cannot forge them there. */
async function clientIp(): Promise<string> {
  const requestHeaders = await headers();
  return requestHeaders.get("x-real-ip") ?? requestHeaders.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}

/** Emails and IPs are personal data. With a key, nobody finds them out by hashing every possible IP. */
function hash(value: string): string {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY must be set");
  return createHmac("sha256", key).update(value).digest("hex");
}
