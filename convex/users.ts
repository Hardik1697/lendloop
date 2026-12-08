import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { currentUser, isAdmin, requireUser } from "./lib/auth";
import { parseChatWebhook } from "./lib/chat";

/** Create or refresh the signed-in user's row from their verified Clerk token. */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Please sign in");
    if (!identity.email || identity.emailVerified === false) {
      throw new ConvexError("A verified email is required");
    }
    const email = identity.email.toLowerCase();
    const firstName = identity.givenName?.trim() || email.split("@")[0];
    const lastName = identity.familyName?.trim() || undefined;
    const existing = await currentUser(ctx);
    if (existing) {
      if (existing.email !== email || existing.firstName !== firstName || existing.lastName !== lastName) {
        await ctx.db.patch(existing._id, { email, firstName, lastName });
      }
      return existing._id;
    }
    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      email,
      firstName,
      lastName,
      trustedLender: false,
      emailNotices: true,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      firstName: user.firstName,
      email: user.email,
      emailNotices: user.emailNotices,
      chat: user.chatWebhook ? { type: user.chatWebhook.type, ending: user.chatWebhook.url.slice(-4) } : null,
      trustedLender: user.trustedLender,
      isAdmin: isAdmin(user),
    };
  },
});

export const setEmailNotices = mutation({
  args: { on: v.boolean() },
  handler: async (ctx, { on }) => {
    const user = await requireUser(ctx);
    await ctx.db.patch(user._id, { emailNotices: on });
  },
});

/** Save or clear the user's Discord/Slack webhook link. */
export const setChatWebhook = mutation({
  args: { url: v.union(v.string(), v.null()) },
  handler: async (ctx, { url }) => {
    const user = await requireUser(ctx);
    await ctx.db.patch(user._id, { chatWebhook: url === null ? undefined : parseChatWebhook(url) });
  },
});
