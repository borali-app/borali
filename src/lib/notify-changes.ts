import { after } from "next/server";
import { webPushSender } from "@/adapters/web-push";
import { sendChangeNotices } from "@/use-cases/change-notices";
import { systemClock } from "./clock";
import { serverSupabase } from "./server-supabase";

/** Call it after changing an Event. The Curator does not wait; what fails is tried again by the hourly job. */
export function notifyChangesAfterResponse(): void {
  after(async () => {
    const sender = webPushSender();
    if (!sender) return;
    try {
      await sendChangeNotices({ supabase: serverSupabase(), clock: systemClock, sender });
    } catch (error) {
      console.error("Change notices failed", error);
    }
  });
}
