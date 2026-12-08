import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { sign, signedText } from "./lib/hmac";

export const MAX_TRIES = 5;
const BATCH = 20;

/** Wait before the next try: 30 s, 1 min, 2 min, 4 min… */
export const backoffMs = (tries: number) => 30_000 * 2 ** Math.max(0, tries - 1);

export const due = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, { now }) =>
    await ctx.db
      .query("outbox")
      .withIndex("by_status", (q) => q.eq("status", "pending").lte("nextTryAt", now))
      .take(BATCH),
});

export const markSent = internalMutation({
  args: { id: v.id("outbox") },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (row?.status === "pending") await ctx.db.patch(id, { status: "sent", lastError: undefined });
  },
});

export const markTryFailed = internalMutation({
  args: { id: v.id("outbox"), error: v.string(), triesSeen: v.number() },
  handler: async (ctx, { id, error, triesSeen }) => {
    const row = await ctx.db.get(id);
    // Two deliveries can overlap; count each attempt once.
    if (!row || row.status !== "pending" || row.tries !== triesSeen) return;
    const tries = row.tries + 1;
    await ctx.db.patch(id, {
      tries,
      lastError: error.slice(0, 300),
      status: tries >= MAX_TRIES ? "failed" : "pending",
      nextTryAt: Date.now() + backoffMs(tries),
    });
  },
});

/** Send due notices to the n8n webhook, signed. Runs after each new notice and every minute. */
export const deliver = internalAction({
  args: {},
  handler: async (ctx) => {
    const url = process.env.N8N_NOTIFY_WEBHOOK_URL;
    const secret = process.env.APP_TO_N8N_SECRET;
    if (!url || !secret) return; // Not configured: notices wait as "pending".
    const rows = await ctx.runQuery(internal.outbox.due, { now: Date.now() });
    for (const row of rows) {
      const body = JSON.stringify({ outboxId: row._id, ...row.payload });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const path = new URL(url).pathname;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-LendLoop-Timestamp": timestamp,
            "X-LendLoop-Signature": await sign(secret, signedText(timestamp, "POST", path, body)),
          },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) await ctx.runMutation(internal.outbox.markSent, { id: row._id });
        else await ctx.runMutation(internal.outbox.markTryFailed, { id: row._id, error: `n8n answered ${res.status}`, triesSeen: row.tries });
      } catch (e) {
        await ctx.runMutation(internal.outbox.markTryFailed, { id: row._id, error: String(e), triesSeen: row.tries });
      }
    }
  },
});
