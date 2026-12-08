import { mutation, query } from "./_generated/server";
import { currentUser, requireUser } from "./lib/auth";

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUser(ctx);
    if (!me) return [];
    const rows = await ctx.db
      .query("notices")
      .withIndex("by_user", (q) => q.eq("userId", me._id))
      .order("desc")
      .take(100);
    return rows.map((n) => ({ _id: n._id, text: n.text, at: n._creationTime, read: !!n.readAt }));
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const unread = await ctx.db
      .query("notices")
      .withIndex("by_user", (q) => q.eq("userId", me._id))
      .collect();
    for (const n of unread) if (!n.readAt) await ctx.db.patch(n._id, { readAt: Date.now() });
  },
});
