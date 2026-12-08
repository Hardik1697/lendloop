import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import type { Category } from "./lib/rules";
import { today } from "./lib/rules";

const plus = (n: number) => {
  const d = new Date(`${today()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

type Tool = [string, Category, "New" | "Good" | "Fair" | "Worn", string, string];
const TOOLS: Tool[] = [
  ["Power drill", "Power tools", "Good", "nora", "18 V drill with two batteries and a charger. Bits for wood and masonry in the case."],
  ["Circular saw", "Power tools", "Fair", "owen", "7¼\" blade, with a spare. Guard works but is a bit stiff."],
  ["Hedge trimmer", "Garden", "Good", "nora", "Electric, 60 cm blade, 10 m cable."],
  ["Lawnmower", "Garden", "Worn", "lucia", "Push mower, cuts fine, grass box has a crack."],
  ["Socket wrench set", "Hand tools", "New", "ben", "40-piece metric set in a hard case, 1/4\" and 1/2\" drive."],
  ["Camping tent", "Camping", "Good", "owen", "Pops up in five minutes. Pegs and footprint included."],
  ["Camp stove", "Camping", "Good", "nora", "Two-burner gas stove. Bring your own canister."],
  ["Stand mixer", "Kitchen", "Good", "lucia", "Bowl, whisk, dough hook and paddle."],
  ["Step ladder", "Other", "Good", "ben", "Aluminium step ladder, folds flat."],
  ["Pressure washer", "Cleaning", "Good", "ben", "1800 W with patio cleaner attachment."],
  ["Carpet cleaner", "Cleaning", "Fair", "nora", "Upright cleaner. Rinse the tank after use, please."],
];

/** Demo data: run once by `npm run setup`. Does nothing if tools already exist. */
export const run = internalMutation({
  args: {
    people: v.array(v.object({ key: v.string(), tokenIdentifier: v.string(), email: v.string(), firstName: v.string(), lastName: v.string() })),
  },
  handler: async (ctx, { people }) => {
    if (await ctx.db.query("tools").first()) return "already seeded";
    const ids: Record<string, Id<"users">> = {};
    for (const p of people) {
      const existing = await ctx.db
        .query("users")
        .withIndex("by_token", (q) => q.eq("tokenIdentifier", p.tokenIdentifier))
        .unique();
      ids[p.key] =
        existing?._id ??
        (await ctx.db.insert("users", {
          tokenIdentifier: p.tokenIdentifier,
          email: p.email.toLowerCase(),
          firstName: p.firstName,
          lastName: p.lastName,
          trustedLender: p.key === "nora",
          emailNotices: true,
        }));
    }
    const tool: Record<string, Id<"tools">> = {};
    for (const [name, category, condition, owner, description] of TOOLS) {
      tool[name] = await ctx.db.insert("tools", { ownerId: ids[owner], name, category, condition, description });
    }
    const req = (name: string, borrower: string, lender: string, s: number, e: number, status: "pending" | "approved" | "declined" | "returned") =>
      ctx.db.insert("requests", {
        toolId: tool[name],
        borrowerId: ids[borrower],
        lenderId: ids[lender],
        startDate: plus(s),
        endDate: plus(e),
        status,
        ...(status !== "pending" ? { decidedAt: Date.now() } : {}),
        ...(status === "returned" ? { returnedAt: Date.now() } : {}),
      });
    await req("Camping tent", "ben", "owen", -6, -3, "approved"); // overdue
    await req("Power drill", "ben", "nora", 6, 7, "pending");
    await req("Hedge trimmer", "ben", "nora", 12, 14, "approved");
    await req("Circular saw", "ben", "owen", 1, 2, "declined");
    await req("Stand mixer", "ben", "lucia", -9, -8, "returned");
    await req("Socket wrench set", "lucia", "ben", 5, 7, "pending");
    await req("Socket wrench set", "owen", "ben", 6, 8, "pending");
    await req("Step ladder", "lucia", "ben", -6, 4, "approved"); // on loan
    await req("Circular saw", "lucia", "owen", -1, 8, "approved"); // on loan
    await req("Pressure washer", "nora", "ben", -15, -14, "returned");
    return "seeded";
  },
});
