import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { isAdmin, requireAdmin } from "./lib/auth";
import { cleanText, LIMITS, fullName, loanState } from "./lib/rules";
import { enqueue } from "./lib/notify";
import { automationLine } from "./requests";
import { closeOpenRequests, isLive } from "./tools";

async function latestFailedNotice(ctx: QueryCtx, requestId: Id<"requests">) {
  const rows = await ctx.db
    .query("outbox")
    .withIndex("by_request", (q) => q.eq("requestId", requestId))
    .collect();
  const failed = rows.filter((o) => o.status === "failed").sort((a, b) => b._creationTime - a._creationTime)[0];
  return failed ? { id: failed._id, error: failed.lastError ?? "Unknown error" } : null;
}

/** Send a failed notice again: it goes back in the queue with a fresh set of tries. */
export const retryNotice = mutation({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(outboxId);
    if (!row) throw new ConvexError("Notice not found");
    if (row.status !== "failed") throw new ConvexError("Only failed notices can be retried");
    await ctx.db.patch(outboxId, { status: "pending", tries: 0, nextTryAt: Date.now(), lastError: undefined });
    await ctx.scheduler.runAfter(0, internal.outbox.deliver, {});
  },
});

export const allLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rs = await ctx.db.query("requests").order("desc").take(500);
    return await Promise.all(
      rs.map(async (r) => {
        const [tool, lender, borrower] = await Promise.all([
          ctx.db.get(r.toolId),
          ctx.db.get(r.lenderId),
          ctx.db.get(r.borrowerId),
        ]);
        return {
          _id: r._id,
          toolName: tool?.name ?? "",
          lender: fullName(lender),
          borrower: fullName(borrower),
          startDate: r.startDate,
          endDate: r.endDate,
          state: loanState(r),
          automation: await automationLine(ctx, r),
          failedNotice: await latestFailedNotice(ctx, r._id),
        };
      }),
    );
  },
});

export const allListings = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const tools = await ctx.db.query("tools").collect();
    return await Promise.all(
      tools
        .filter((t) => !t.deletedAt)
        .map(async (t) => ({
          _id: t._id,
          name: t.name,
          category: t.category,
          owner: fullName(await ctx.db.get(t.ownerId)),
          removed: !isLive(t),
          removedReason: t.removedReason ?? null,
        })),
    );
  },
});

export const people = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    const tools = await ctx.db.query("tools").collect();
    return users.map((u) => ({
      _id: u._id,
      name: fullName(u),
      email: u.email,
      isAdmin: isAdmin(u),
      tools: tools.filter((t) => t.ownerId === u._id && isLive(t)).length,
      trustedLender: u.trustedLender,
    }));
  },
});

/** Remove any listing with a reason (rule 13). An active loan runs on until returned. */
export const removeListing = mutation({
  args: { toolId: v.id("tools"), reason: v.string() },
  handler: async (ctx, { toolId, reason }) => {
    await requireAdmin(ctx);
    const why = cleanText(reason, LIMITS.reason, "Reason");
    const tool = await ctx.db.get(toolId);
    if (!tool || !isLive(tool)) return;
    await ctx.db.patch(toolId, { removedAt: Date.now(), removedReason: why });
    await closeOpenRequests(ctx, toolId, "This tool was removed from LendLoop.", true);
    const owner = await ctx.db.get(tool.ownerId);
    if (owner) {
      await enqueue(ctx, {
        event: "listing_removed",
        recipient: owner,
        message: `Your ${tool.name} was removed from LendLoop. Reason: ${why}`,
      });
    }
  },
});

export const setTrusted = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});
