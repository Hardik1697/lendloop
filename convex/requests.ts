import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { currentUser, isAdmin, requireRequestRole, requireUser } from "./lib/auth";
import { noticeForRequest } from "./lib/notify";
import { dayCount, isDay, loanState, MAX_LOAN_DAYS, overlaps, shortName, today } from "./lib/rules";
import { isLive } from "./tools";

/** Ask to borrow a tool (rules 6–8). */
export const create = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || !isLive(tool)) throw new ConvexError("Tool not found");
    if (tool.ownerId === me._id) throw new ConvexError("You can't borrow your own tool");
    if (!isDay(startDate) || !isDay(endDate)) throw new ConvexError("Pick valid dates");
    if (startDate < today()) throw new ConvexError("Dates must start today or later");
    if (endDate < startDate) throw new ConvexError("The end date must be on or after the start date");
    if (dayCount(startDate, endDate) > MAX_LOAN_DAYS) {
      throw new ConvexError(`Loans can be at most ${MAX_LOAN_DAYS} days`);
    }
    const existing = await ctx.db
      .query("requests")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId))
      .collect();
    const range = { startDate, endDate };
    if (existing.some((r) => r.status === "approved" && overlaps(r, range))) {
      throw new ConvexError("Those dates are already booked");
    }
    if (existing.some((r) => r.status === "pending" && r.borrowerId === me._id && overlaps(r, range))) {
      throw new ConvexError("You already asked for these dates");
    }
    const id = await ctx.db.insert("requests", {
      toolId,
      borrowerId: me._id,
      lenderId: tool.ownerId,
      startDate,
      endDate,
      status: "pending",
    });
    await noticeForRequest(ctx, (await ctx.db.get(id))!, "request_created");
    return id;
  },
});

/** Lender approves; overlapping pending requests are declined automatically (rule 8). */
export const approve = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const { request } = await requireRequestRole(ctx, requestId, "lender");
    if (request.status !== "pending") throw new ConvexError("This request is no longer waiting");
    const tool = await ctx.db.get(request.toolId);
    if (!tool || !isLive(tool)) throw new ConvexError("Tool not found");
    if (request.endDate < today()) throw new ConvexError("These dates have passed");
    const others = await ctx.db
      .query("requests")
      .withIndex("by_tool", (q) => q.eq("toolId", request.toolId))
      .collect();
    if (others.some((r) => r.status === "approved" && overlaps(r, request))) {
      throw new ConvexError("Those dates are already booked");
    }
    await ctx.db.patch(requestId, { status: "approved", decidedAt: Date.now() });
    await noticeForRequest(ctx, { ...request, status: "approved" }, "request_approved");
    for (const r of others) {
      if (r._id !== requestId && r.status === "pending" && overlaps(r, request)) {
        const reason = "Those dates were given to another neighbour.";
        await ctx.db.patch(r._id, { status: "declined", decidedAt: Date.now(), closedReason: reason });
        await noticeForRequest(ctx, { ...r, status: "declined" }, "request_declined", reason);
      }
    }
  },
});

export const decline = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const { request } = await requireRequestRole(ctx, requestId, "lender");
    if (request.status !== "pending") throw new ConvexError("This request is no longer waiting");
    await ctx.db.patch(requestId, { status: "declined", decidedAt: Date.now() });
    await noticeForRequest(ctx, { ...request, status: "declined" }, "request_declined");
  },
});

/** Borrower cancels while pending, or after approval until the start date (rule 9). */
export const cancel = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const { request } = await requireRequestRole(ctx, requestId, "borrower");
    const canCancel =
      request.status === "pending" || (request.status === "approved" && today() < request.startDate);
    if (!canCancel) throw new ConvexError("This request can't be cancelled any more");
    await ctx.db.patch(requestId, { status: "cancelled", decidedAt: Date.now() });
    await noticeForRequest(ctx, { ...request, status: "cancelled" }, "request_cancelled");
  },
});

/** Only the lender marks a loan returned (rule 10), once it has started. */
export const markReturned = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const { request } = await requireRequestRole(ctx, requestId, "lender");
    if (request.status !== "approved" || request.startDate > today()) {
      throw new ConvexError("Only a tool that's out on loan can be marked returned");
    }
    await ctx.db.patch(requestId, { status: "returned", returnedAt: Date.now() });
    await noticeForRequest(ctx, { ...request, status: "returned" }, "loan_returned");
  },
});

/** Latest automation line for a request, e.g. "Reminder sent" or "Notice retrying". */
export async function automationLine(ctx: QueryCtx, r: Doc<"requests">) {
  const reminders = await ctx.db
    .query("reminders")
    .withIndex("by_request_day", (q) => q.eq("requestId", r._id))
    .collect();
  const lastReminder = reminders.sort((a, b) => b._creationTime - a._creationTime)[0];
  const outbox = await ctx.db
    .query("outbox")
    .withIndex("by_request", (q) => q.eq("requestId", r._id))
    .collect();
  const lastNotice = outbox.sort((a, b) => b._creationTime - a._creationTime)[0];
  return {
    reminder: lastReminder
      ? { at: lastReminder._creationTime, status: lastReminder.status, count: reminders.length }
      : null,
    notice: lastNotice ? { at: lastNotice._creationTime, status: lastNotice.status, tries: lastNotice.tries } : null,
  };
}

/** One row for a request, from one side's point of view. Emails only after approval (rule 12). */
async function row(ctx: QueryCtx, r: Doc<"requests">, side: "lender" | "borrower") {
  const tool = await ctx.db.get(r.toolId);
  const other = await ctx.db.get(side === "lender" ? r.borrowerId : r.lenderId);
  const state = loanState(r);
  const shared = r.status === "approved" || r.status === "returned";
  return {
    _id: r._id,
    toolName: tool?.name ?? "Removed tool",
    other: shortName(other),
    otherEmail: shared ? (other?.email ?? null) : null,
    startDate: r.startDate,
    endDate: r.endDate,
    state,
    closedReason: r.closedReason ?? null,
    canCancel: side === "borrower" && (r.status === "pending" || (r.status === "approved" && today() < r.startDate)),
    canDecide: side === "lender" && r.status === "pending",
    canReturn: side === "lender" && r.status === "approved" && r.startDate <= today(),
    automation: await automationLine(ctx, r),
  };
}

const EVENT_TEXT: Record<string, string> = {
  request_created: "Request sent",
  request_approved: "Approved",
  request_declined: "Declined",
  request_cancelled: "Cancelled by the borrower",
  loan_returned: "Marked returned",
};
const NOTICE_TEXT: Record<string, string> = { sent: "notice sent", pending: "notice waiting", failed: "notice failed" };

/** Timeline of one request, for its lender, its borrower or an admin. */
export const activity = query({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const me = await requireUser(ctx);
    const r = await ctx.db.get(requestId);
    if (!r || (r.lenderId !== me._id && r.borrowerId !== me._id && !isAdmin(me))) {
      throw new ConvexError("Request not found");
    }
    const items: { at: number; text: string; tone?: "bad" }[] = [];
    const outbox = await ctx.db
      .query("outbox")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .collect();
    const seen = new Set(outbox.map((o) => o.event));
    if (!seen.has("request_created")) items.push({ at: r._creationTime, text: "Request sent" });
    for (const o of outbox) {
      items.push({
        at: o._creationTime,
        text: `${EVENT_TEXT[o.event] ?? o.event} · ${NOTICE_TEXT[o.status]}`,
        tone: o.status === "failed" ? "bad" : undefined,
      });
    }
    // Older changes made before notices existed (for example, seeded data).
    const decided = { approved: "request_approved", declined: "request_declined", cancelled: "request_cancelled" } as const;
    if (r.decidedAt && r.status in decided && !seen.has(decided[r.status as keyof typeof decided])) {
      items.push({ at: Math.max(r.decidedAt, r._creationTime + 1), text: EVENT_TEXT[decided[r.status as keyof typeof decided]] });
    }
    if (r.returnedAt && !seen.has("loan_returned")) items.push({ at: Math.max(r.returnedAt, r._creationTime + 2), text: EVENT_TEXT.loan_returned });
    const reminders = await ctx.db
      .query("reminders")
      .withIndex("by_request_day", (q) => q.eq("requestId", requestId))
      .collect();
    for (const m of reminders) {
      items.push({
        at: m._creationTime,
        text: m.status === "sent" ? "Overdue reminder sent" : "Overdue reminder failed",
        tone: m.status === "failed" ? "bad" : undefined,
      });
    }
    return items.sort((a, b) => a.at - b.at);
  },
});

const ORDER = ["overdue", "pending", "on_loan", "approved", "returned", "declined", "cancelled"];
const sortRows = <T extends { state: string; startDate: string }>(rows: T[]) =>
  rows.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || b.startDate.localeCompare(a.startDate));

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUser(ctx);
    if (!me) return [];
    const rs = await ctx.db
      .query("requests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .collect();
    return sortRows(await Promise.all(rs.map((r) => row(ctx, r, "borrower"))));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUser(ctx);
    if (!me) return [];
    const rs = await ctx.db
      .query("requests")
      .withIndex("by_lender", (q) => q.eq("lenderId", me._id))
      .collect();
    const rows = await Promise.all(rs.map((r) => row(ctx, r, "lender")));
    // Pending requests that overlap another pending one get a warning line.
    const pending = rs.filter((r) => r.status === "pending");
    return sortRows(
      rows.map((x) => {
        const r = rs.find((q) => q._id === x._id)!;
        const clash = pending.find((p) => p._id !== r._id && p.toolId === r.toolId && overlaps(p, r));
        return { ...x, overlapsWith: r.status === "pending" && clash ? rows.find((o) => o._id === clash._id)!.other : null };
      }),
    );
  },
});

export const counts = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUser(ctx);
    if (!me) return { incoming: 0, unread: 0 };
    const incoming = await ctx.db
      .query("requests")
      .withIndex("by_lender", (q) => q.eq("lenderId", me._id))
      .collect();
    const notices = await ctx.db
      .query("notices")
      .withIndex("by_user", (q) => q.eq("userId", me._id))
      .collect();
    return {
      incoming: incoming.filter((r) => r.status === "pending").length,
      unread: notices.filter((n) => !n.readAt).length,
    };
  },
});
