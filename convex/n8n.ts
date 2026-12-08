import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { dateRange } from "./lib/notify";
import { today } from "./lib/rules";

/** Write one inbox notice per key; a retried write-back finds the key and stops. */
async function writeNotice(ctx: MutationCtx, n: { key: string; userId: Id<"users">; text: string; requestId?: Id<"requests"> }) {
  const existing = await ctx.db
    .query("notices")
    .withIndex("by_key", (q) => q.eq("key", n.key))
    .unique();
  if (existing) return false;
  await ctx.db.insert("notices", n);
  return true;
}

/** n8n confirms a request notice went out. Idempotent on the outbox id. */
export const noticeDelivered = internalMutation({
  args: { outboxId: v.id("outbox"), email: v.union(v.literal("sent"), v.literal("skipped")) },
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.db.get(outboxId);
    if (!row) return "unknown";
    if (row.status !== "sent") await ctx.db.patch(outboxId, { status: "sent", lastError: undefined });
    const fresh = await writeNotice(ctx, {
      key: `outbox:${outboxId}`,
      userId: row.recipientId,
      text: row.payload.message,
      requestId: row.requestId,
    });
    return fresh ? "ok" : "duplicate";
  },
});

/**
 * Loans past their end date and not returned, minus those already reminded today.
 * Only the fields a reminder needs leave Convex.
 */
export const overdue = internalQuery({
  args: {},
  handler: async (ctx) => {
    const day = today();
    const approved = await ctx.db
      .query("requests")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();
    const rows = [];
    for (const r of approved.filter((x) => x.endDate < day)) {
      const done = await ctx.db
        .query("reminders")
        .withIndex("by_request_day", (q) => q.eq("requestId", r._id).eq("day", day))
        .unique();
      if (done?.status === "sent") continue;
      const [borrower, lender, tool] = await Promise.all([ctx.db.get(r.borrowerId), ctx.db.get(r.lenderId), ctx.db.get(r.toolId)]);
      if (!borrower || !lender || !tool) continue;
      rows.push({
        requestId: r._id,
        day,
        to: { firstName: borrower.firstName, email: borrower.emailNotices ? borrower.email : null },
        message: `Reminder: the ${tool.name} you borrowed from ${lender.firstName} was due back on ${dateRange(r.endDate, r.endDate)}. Please return it.`,
      });
    }
    return rows;
  },
});

/** n8n reports a reminder. One record per loan per day; a failed day can later turn into sent. */
export const recordReminder = internalMutation({
  args: {
    requestId: v.id("requests"),
    day: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { requestId, day, status, error }) => {
    const request = await ctx.db.get(requestId);
    if (!request || request.status !== "approved") return "not overdue";
    const existing = await ctx.db
      .query("reminders")
      .withIndex("by_request_day", (q) => q.eq("requestId", requestId).eq("day", day))
      .unique();
    if (existing && (existing.status === "sent" || status === "failed")) return "duplicate";
    if (existing) await ctx.db.patch(existing._id, { status, error: undefined });
    else await ctx.db.insert("reminders", { requestId, day, status, error: error?.slice(0, 300) });
    if (status === "sent") {
      const tool = await ctx.db.get(request.toolId);
      const lender = await ctx.db.get(request.lenderId);
      await writeNotice(ctx, {
        key: `reminder:${requestId}:${day}`,
        userId: request.borrowerId,
        requestId,
        text: `Reminder: the ${tool?.name ?? "tool"} was due back on ${dateRange(request.endDate, request.endDate)}. Please return it to ${lender?.firstName ?? "the lender"}.`,
      });
    }
    return "ok";
  },
});

/** n8n's error workflow reports a failed run, so failures show in the admin view. */
export const recordRun = internalMutation({
  args: {
    runKey: v.string(),
    workflow: v.string(),
    error: v.string(),
    outboxId: v.optional(v.string()),
    channel: v.optional(v.union(v.literal("email"), v.literal("chat"))),
  },
  handler: async (ctx, { runKey, workflow, error, outboxId, channel }) => {
    const existing = await ctx.db
      .query("automationRuns")
      .withIndex("by_run_key", (q) => q.eq("runKey", runKey))
      .unique();
    if (existing) return "duplicate";
    const id = outboxId ? ctx.db.normalizeId("outbox", outboxId) : null;
    const row = id ? await ctx.db.get(id) : null;
    await ctx.db.insert("automationRuns", {
      runKey,
      workflow: workflow.slice(0, 100),
      status: "error",
      error: error.slice(0, 500),
      requestId: row?.requestId,
    });
    // A notice whose email failed counts as failed, so it shows (with Retry) in the admin view.
    // A failed chat post is logged but doesn't fail a notice that may have reached the inbox and email.
    if (row && row.status !== "failed" && channel !== "chat") await ctx.db.patch(row._id, { status: "failed", lastError: error.slice(0, 300) });
    return "ok";
  },
});
