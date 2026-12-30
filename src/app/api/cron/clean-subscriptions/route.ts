import { removeOldPageRequests } from "@/use-cases/page-requests";
import { removeInactiveSubscriptions } from "@/use-cases/push-subscriptions";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

/** What the privacy policy says is deleted after a while. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const context = { supabase: serverSupabase(), clock: systemClock };
  // One failing does not keep the other from running.
  const [subscriptions, pageRequests] = await Promise.allSettled([
    removeInactiveSubscriptions(context),
    removeOldPageRequests(context),
  ]);
  if (subscriptions.status === "rejected") throw subscriptions.reason;
  if (pageRequests.status === "rejected") throw pageRequests.reason;
  return Response.json({ subscriptions: subscriptions.value.removed, pageRequests: pageRequests.value.removed });
}
