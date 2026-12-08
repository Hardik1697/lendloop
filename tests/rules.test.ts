import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { addDays, setup } from "./setup";
import { sign, signedText, verify } from "../convex/lib/hmac";
import { MAX_TRIES } from "../convex/outbox";

describe("loan rules", () => {
  test("no borrowing your own tool (rule 6)", async () => {
    const { priya, drill } = await setup();
    await expect(
      priya.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(2) }),
    ).rejects.toThrow(/your own tool/);
  });

  test("dates start today or later and last at most 30 days (rule 7)", async () => {
    const { sam, drill } = await setup();
    const ask = (s: number, e: number) =>
      sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(s), endDate: addDays(e) });
    await expect(ask(-1, 1)).rejects.toThrow(/today or later/);
    await expect(ask(3, 2)).rejects.toThrow(/on or after/);
    await expect(ask(0, 30)).rejects.toThrow(/at most 30/);
    await ask(0, 29);
  });

  test("approving declines overlapping requests and blocks those dates (rule 8)", async () => {
    const { t, sam, mei, priya, drill } = await setup();
    const a = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(5), endDate: addDays(7) });
    const b = await mei.mutation(api.requests.create, { toolId: drill, startDate: addDays(6), endDate: addDays(8) });
    const c = await mei.mutation(api.requests.create, { toolId: drill, startDate: addDays(9), endDate: addDays(9) });
    expect((await priya.query(api.requests.incoming, {})).find((r) => r._id === a)!.overlapsWith).toBe("Mei");
    await priya.mutation(api.requests.approve, { requestId: a });
    await t.run(async (ctx) => {
      expect((await ctx.db.get(b))!.status).toBe("declined");
      expect((await ctx.db.get(c))!.status).toBe("pending");
    });
    await expect(
      mei.mutation(api.requests.create, { toolId: drill, startDate: addDays(7), endDate: addDays(7) }),
    ).rejects.toThrow(/already booked/);
  });

  test("borrower can cancel until the start date (rule 9)", async () => {
    const { sam, priya, drill } = await setup();
    const future = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(3), endDate: addDays(4) });
    await priya.mutation(api.requests.approve, { requestId: future });
    await sam.mutation(api.requests.cancel, { requestId: future });
    const now = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(0), endDate: addDays(1) });
    await priya.mutation(api.requests.approve, { requestId: now });
    await expect(sam.mutation(api.requests.cancel, { requestId: now })).rejects.toThrow(/can't be cancelled/);
  });

  test("returned only once the loan has started (rule 10)", async () => {
    const { sam, priya, drill } = await setup();
    const later = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(3), endDate: addDays(4) });
    await priya.mutation(api.requests.approve, { requestId: later });
    await expect(priya.mutation(api.requests.markReturned, { requestId: later })).rejects.toThrow(/out on loan/);
  });

  test("overdue = end date passed and not returned (rule 11)", async () => {
    const { t, sam, drill, priya } = await setup();
    await t.run(async (ctx) => {
      const tool = (await ctx.db.get(drill))!;
      const borrower = (await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", "sam@example.com")).unique())!;
      await ctx.db.insert("requests", {
        toolId: drill,
        borrowerId: borrower._id,
        lenderId: tool.ownerId,
        startDate: addDays(-5),
        endDate: addDays(-2),
        status: "approved",
      });
    });
    expect((await sam.query(api.requests.mine, {}))[0].state).toBe("overdue");
    const mine = await priya.query(api.tools.mine, {});
    expect(mine[0]).toMatchObject({ onLoan: true, overdue: true, borrower: "Sam" });
  });

  test("an owner can't delete a booked tool; deleting declines waiting requests (rule 4)", async () => {
    const { t, sam, mei, priya, drill } = await setup();
    const booked = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(3), endDate: addDays(4) });
    await priya.mutation(api.requests.approve, { requestId: booked });
    await expect(priya.mutation(api.tools.remove, { toolId: drill })).rejects.toThrow(/on loan or booked/);
    await sam.mutation(api.requests.cancel, { requestId: booked });
    const waiting = await mei.mutation(api.requests.create, { toolId: drill, startDate: addDays(5), endDate: addDays(5) });
    await priya.mutation(api.tools.remove, { toolId: drill });
    await t.run(async (ctx) => {
      expect((await ctx.db.get(waiting))!.status).toBe("declined");
    });
    expect(await sam.query(api.tools.listPublic, {})).toEqual([]);
  });

  test("tools out on loan are hidden from the public page (rule 3)", async () => {
    const { anon, sam, priya, drill } = await setup();
    const r = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(0), endDate: addDays(1) });
    await priya.mutation(api.requests.approve, { requestId: r });
    expect(await anon.query(api.tools.listPublic, {})).toEqual([]);
  });

  test("every status change queues a notice for the other side, with minimal fields", async () => {
    const { t, sam, priya, drill } = await setup();
    const r = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(1) });
    await priya.mutation(api.requests.approve, { requestId: r });
    await t.run(async (ctx) => {
      const rows = await ctx.db.query("outbox").collect();
      expect(rows.map((o) => o.event)).toEqual(["request_created", "request_approved"]);
      expect(Object.keys(rows[0].payload).sort()).toEqual(["event", "message", "to"]);
      expect(rows[1].payload.to).toEqual({ firstName: "Sam", email: "sam@example.com" });
    });
  });
});

describe("notice queue", () => {
  test("a failing notice backs off, then shows as failed", async () => {
    const { t, sam, drill } = await setup();
    await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(1) });
    const id = await t.run(async (ctx) => (await ctx.db.query("outbox").first())!._id);
    await t.mutation(internal.outbox.markTryFailed, { id, error: "n8n answered 500", triesSeen: 0 });
    // A second, overlapping delivery of the same attempt is not counted again.
    await t.mutation(internal.outbox.markTryFailed, { id, error: "n8n answered 500", triesSeen: 0 });
    const first = await t.run(async (ctx) => (await ctx.db.get(id))!);
    expect(first).toMatchObject({ status: "pending", tries: 1 });
    expect(first.nextTryAt).toBeGreaterThan(Date.now() + 20_000);
    for (let i = 1; i < MAX_TRIES; i++) await t.mutation(internal.outbox.markTryFailed, { id, error: "down", triesSeen: i });
    expect((await t.run(async (ctx) => (await ctx.db.get(id))!)).status).toBe("failed");
  });
});

describe("signatures", () => {
  const secret = "test-secret";
  const now = 1_800_000_000;
  const req = async (over: Partial<{ ts: number; body: string; path: string; secret: string }> = {}) => {
    const ts = String(over.ts ?? now);
    const signature = await sign(over.secret ?? secret, signedText(ts, "POST", "/n8n/reminders", '{"a":1}'));
    return { timestamp: ts, signature, method: "POST", path: over.path ?? "/n8n/reminders", body: over.body ?? '{"a":1}' };
  };

  test("a correct, fresh signature passes", async () => {
    expect(await verify(secret, await req(), now)).toBe(true);
  });
  test("wrong secret, changed body, other path, old or missing timestamp all fail", async () => {
    expect(await verify(secret, await req({ secret: "other" }), now)).toBe(false);
    expect(await verify(secret, await req({ body: '{"a":2}' }), now)).toBe(false);
    expect(await verify(secret, await req({ path: "/n8n/automation-runs" }), now)).toBe(false);
    expect(await verify(secret, await req({ ts: now - 600 }), now)).toBe(false);
    expect(await verify(secret, { ...(await req()), timestamp: null }, now)).toBe(false);
  });
});
