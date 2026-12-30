"use server";

import { refresh } from "next/cache";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";
import { setMonthlyReminder } from "@/use-cases/monthly-reminders";

export async function setReminder(token: string, isOn: boolean): Promise<void> {
  await setMonthlyReminder({ supabase: serverSupabase(), clock: systemClock, token, isOn });
  refresh();
}
