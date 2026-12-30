import { describe, expect, it } from "vitest";
import { MailLimitReached, type Email } from "@/adapters/resend";
import { fakeClock } from "@/testing/fake-clock";
import { createCity } from "@/testing/test-agenda";
import { signedInMember, testEmail } from "@/testing/test-member";
import { testSupabase } from "@/testing/test-supabase";
import { getMonthlyReminder, sendMonthlyReminders, setMonthlyReminder } from "./monthly-reminders";
import { removeProducerAccount } from "./producer-accounts";

const admin = testSupabase();
const JANUARY = "2031-01-01T12:00:00Z";
const FEBRUARY = "2031-02-01T12:00:00Z";

async function setUp({ invitedAt = "2030-12-10T12:00:00Z", pages = ["Coco de Roda"] } = {}) {
  const city = await createCity(admin);
  const email = testEmail();
  const ids: number[] = [];
  for (const name of pages) {
    const { data } = await admin.from("producer").insert({ city_id: city.id, name }).select("id").single().throwOnError();
    ids.push(data!.id);
    await admin.from("producer_account").insert({ producer_id: data!.id, email, invited_at: invitedAt }).throwOnError();
  }
  const received: Email[] = [];
  // Other tests' accounts are reached too: only this person's emails are looked at.
  const run = (at: string, fail?: Error) =>
    sendMonthlyReminders({
      supabase: admin,
      clock: fakeClock(at),
      maxCount: 1000,
      pauseMs: 0,
      mailer: {
        send: async (message) => {
          if (message.to !== email) return;
          if (fail) throw fail;
          received.push(message);
        },
      },
    });
  return { city, email, ids, received, run };
}

const tokenIn = (message: Email) => /desligar\?codigo=(\S+)/.exec(message.text)![1];

describe("monthly reminders", () => {
  it("go out once a month to each person, even with several pages or if the job runs again", async () => {
    const { received, run } = await setUp({ pages: ["Maracatu", "Coco de Roda"] });
    await run(JANUARY);
    await run("2031-01-02T12:00:00Z");
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      subject: "Sua programação de janeiro no Borali",
      text: expect.stringContaining("Coco de Roda e Maracatu"),
      unsubscribeUrl: `https://www.eiborali.com.br/api/lembretes/desligar?codigo=${tokenIn(received[0])}`,
    });
    await run(FEBRUARY);
    expect(received.map(({ subject }) => subject)).toEqual([
      "Sua programação de janeiro no Borali",
      "Sua programação de fevereiro no Borali",
    ]);
    expect(received[1].idempotencyKey).not.toBe(received[0].idempotencyKey);
  });

  it("do not repeat when two jobs run at the same time", async () => {
    const { received, run } = await setUp();
    await Promise.all([run(JANUARY), run(JANUARY)]);
    await run(JANUARY);
    expect(received).toHaveLength(1);
  });

  it("wait for the next month when the person was invited during this one", async () => {
    // Still December 31 in Natal.
    const before = await setUp({ invitedAt: "2031-01-01T02:59:00Z" });
    const after = await setUp({ invitedAt: "2031-01-01T03:01:00Z" });
    await before.run("2031-01-03T12:00:00Z");
    expect(before.received).toHaveLength(1);
    await after.run("2031-01-03T12:00:00Z");
    expect(after.received).toHaveLength(0);
    await after.run(FEBRUARY);
    expect(after.received).toHaveLength(1);
  });

  it("are tried again by the next run when they fail", async () => {
    const { received, run } = await setUp();
    expect((await run(JANUARY, new Error("Resend responded 500"))).failed).toBeGreaterThan(0);
    expect((await run(JANUARY, new MailLimitReached("429"))).failed).toBeGreaterThan(0);
    await run("2031-01-02T12:00:00Z");
    expect(received).toHaveLength(1);
  });

  it("stop with the link in the email, and come back with it", async () => {
    const { received, run } = await setUp();
    const context = { supabase: admin, clock: fakeClock(JANUARY) };
    await run(JANUARY);
    const token = tokenIn(received[0]);
    expect(await getMonthlyReminder({ supabase: admin, token })).toEqual({ isOn: true });

    expect(await setMonthlyReminder({ ...context, token, isOn: false })).toBe(true);
    expect(await getMonthlyReminder({ supabase: admin, token })).toEqual({ isOn: false });
    await run(FEBRUARY);
    expect(received).toHaveLength(1);

    await setMonthlyReminder({ ...context, token, isOn: true });
    await run("2031-02-02T12:00:00Z");
    expect(received).toHaveLength(2);
    // The same link keeps working.
    expect(tokenIn(received[1])).toBe(token);

    for (const wrong of ["", "x", crypto.randomUUID()]) {
      expect(await setMonthlyReminder({ ...context, token: wrong, isOn: false })).toBe(false);
      expect(await getMonthlyReminder({ supabase: admin, token: wrong })).toBeNull();
    }
  });

  it("forget the person once they take care of no page", async () => {
    const { city, email, ids, received, run } = await setUp({ pages: ["A", "B"] });
    const { supabase: curator } = await signedInMember(admin, { cities: [city] });
    await run(JANUARY);
    const token = tokenIn(received[0]);
    await removeProducerAccount({ supabase: curator, producerId: ids[0], email });
    expect(await getMonthlyReminder({ supabase: admin, token })).not.toBeNull();
    await removeProducerAccount({ supabase: curator, producerId: ids[1], email });
    expect(await getMonthlyReminder({ supabase: admin, token })).toBeNull();
    await run(FEBRUARY);
    expect(received).toHaveLength(1);
  });

  it("are out of reach of anyone but the server", async () => {
    const { supabase: member } = await signedInMember(admin, { cities: [await createCity(admin)] });
    expect((await member.from("monthly_reminder").select()).error?.code).toBe("42501");
    expect((await member.rpc("claim_monthly_reminder", { month: "2031-01-01" })).error?.code).toBe("42501");
  });
});
