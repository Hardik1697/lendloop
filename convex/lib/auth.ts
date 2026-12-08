import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type Ctx = QueryCtx | MutationCtx;

/** Admins are listed by email in the ADMIN_EMAILS server setting, never chosen in the UI. */
export function isAdminEmail(email: string): boolean {
  const list = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

export function isAdmin(user: Doc<"users">): boolean {
  return isAdminEmail(user.email);
}

/** The signed-in user's row, or null when signed out or not yet stored. */
export async function currentUser(ctx: Ctx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireUser(ctx: Ctx): Promise<Doc<"users">> {
  const user = await currentUser(ctx);
  if (!user) throw new ConvexError("Please sign in");
  return user;
}

export async function requireAdmin(ctx: Ctx): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (!isAdmin(user)) throw new ConvexError("Admins only");
  return user;
}

/** A live tool the signed-in user owns. Admin status does not grant ownership. */
export async function requireToolOwner(ctx: Ctx, toolId: Id<"tools">) {
  const user = await requireUser(ctx);
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.deletedAt || tool.removedAt) throw new ConvexError("Tool not found");
  if (tool.ownerId !== user._id) throw new ConvexError("You can only change your own tools");
  return { user, tool };
}

/** A request the signed-in user is part of, in the given role. */
export async function requireRequestRole(
  ctx: Ctx,
  requestId: Id<"requests">,
  role: "lender" | "borrower",
) {
  const user = await requireUser(ctx);
  const request = await ctx.db.get(requestId);
  if (!request) throw new ConvexError("Request not found");
  const ownerOfRole = role === "lender" ? request.lenderId : request.borrowerId;
  if (ownerOfRole !== user._id) throw new ConvexError(`Only the ${role} can do this`);
  return { user, request };
}
