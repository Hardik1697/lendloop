import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { category, condition } from "./schema";
import { currentUser, requireToolOwner, requireUser } from "./lib/auth";
import { cleanText, LIMITS, loanState, shortName, today } from "./lib/rules";
import { noticeForRequest } from "./lib/notify";

type Ctx = QueryCtx | MutationCtx;

export const isLive = (t: Doc<"tools">) => !t.deletedAt && !t.removedAt;

async function requestsFor(ctx: Ctx, toolId: Id<"tools">) {
  return await ctx.db
    .query("requests")
    .withIndex("by_tool", (q) => q.eq("toolId", toolId))
    .collect();
}

/** Whether a tool is out right now, and which future dates are booked. */
export function availability(requests: Doc<"requests">[], day = today()) {
  const approved = requests.filter((r) => r.status === "approved");
  const out = approved.find((r) => r.startDate <= day);
  const booked = approved
    .filter((r) => r.startDate > day)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((r) => ({ start: r.startDate, end: r.endDate }));
  return {
    onLoan: !!out,
    until: out?.endDate ?? null,
    overdue: out ? loanState(out, day) === "overdue" : false,
    booked,
    pending: requests.filter((r) => r.status === "pending").length,
  };
}

/** Public page: available tools, name and category only (no owner details). */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = (await ctx.db.query("tools").collect()).filter(isLive);
    const rows = [];
    for (const t of tools) {
      if (!availability(await requestsFor(ctx, t._id)).onLoan) {
        rows.push({ key: t._id, name: t.name, category: t.category });
      }
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const browse = query({
  args: { category: v.optional(category), availableOnly: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").collect();
    const rows = [];
    for (const t of tools.filter(isLive)) {
      const status = availability(await requestsFor(ctx, t._id));
      if (args.availableOnly && status.onLoan) continue;
      const owner = await ctx.db.get(t.ownerId);
      rows.push({
        _id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        lender: shortName(owner),
        trusted: owner?.trustedLender ?? false,
        isMine: t.ownerId === me._id,
        status: { onLoan: status.onLoan, until: status.until, booked: status.booked },
      });
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const get = query({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    const t = await ctx.db.get(toolId);
    if (!t || !isLive(t)) return null;
    const owner = await ctx.db.get(t.ownerId);
    const status = availability(await requestsFor(ctx, t._id));
    const taken = (await requestsFor(ctx, t._id))
      .filter((r) => r.status === "approved")
      .map((r) => ({ start: r.startDate, end: r.endDate }));
    return {
      _id: t._id,
      name: t.name,
      category: t.category,
      condition: t.condition,
      description: t.description,
      lender: shortName(owner),
      trusted: owner?.trustedLender ?? false,
      isMine: t.ownerId === me._id,
      onLoan: status.onLoan,
      until: status.until,
      taken,
      today: today(),
    };
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUser(ctx);
    if (!me) return [];
    const tools = (
      await ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
        .collect()
    ).filter(isLive);
    const rows = [];
    for (const t of tools) {
      const requests = await requestsFor(ctx, t._id);
      const status = availability(requests);
      const current = requests.find((r) => r.status === "approved" && r.startDate <= today());
      const borrower = current ? await ctx.db.get(current.borrowerId) : null;
      rows.push({
        _id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        description: t.description,
        onLoan: status.onLoan,
        overdue: status.overdue,
        until: status.until,
        borrower: borrower ? shortName(borrower) : null,
        booked: status.booked.length,
        pending: status.pending,
      });
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

const fields = {
  name: v.string(),
  category,
  condition,
  description: v.string(),
};

function clean(args: { name: string; description: string }) {
  return {
    name: cleanText(args.name, LIMITS.name, "Name"),
    description: cleanText(args.description, LIMITS.description, "Description"),
  };
}

export const create = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    return await ctx.db.insert("tools", {
      ownerId: me._id,
      category: args.category,
      condition: args.condition,
      ...clean(args),
    });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...fields },
  handler: async (ctx, { toolId, ...args }) => {
    await requireToolOwner(ctx, toolId);
    await ctx.db.patch(toolId, { category: args.category, condition: args.condition, ...clean(args) });
  },
});

/** Close the tool's open requests when it leaves the board, telling each borrower. */
export async function closeOpenRequests(
  ctx: MutationCtx,
  toolId: Id<"tools">,
  reason: string,
  keepActiveLoan: boolean,
) {
  const day = today();
  for (const r of await requestsFor(ctx, toolId)) {
    const active = r.status === "approved" && r.startDate <= day;
    if (r.status === "pending" || (r.status === "approved" && !(keepActiveLoan && active))) {
      await ctx.db.patch(r._id, { status: "declined", decidedAt: Date.now(), closedReason: reason });
      await noticeForRequest(ctx, { ...r, status: "declined" }, "request_declined", reason);
    }
  }
}

/** Owner delete (rule 4): blocked while on loan or booked; pending requests are declined. */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    await requireToolOwner(ctx, toolId);
    const status = availability(await requestsFor(ctx, toolId));
    if (status.onLoan || status.booked.length) {
      throw new ConvexError("You can't delete a tool while it's on loan or booked");
    }
    await closeOpenRequests(ctx, toolId, "The owner removed this tool.", false);
    await ctx.db.patch(toolId, { deletedAt: Date.now() });
  },
});
