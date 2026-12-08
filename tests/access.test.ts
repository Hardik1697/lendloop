import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import { addDays, setup } from "./setup";

describe("signed out", () => {
  test("public list shows name and category only, never owner details", async () => {
    const { anon } = await setup();
    const rows = await anon.query(api.tools.listPublic, {});
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual(["category", "key", "name"]);
  });

  test("everything else needs sign-in", async () => {
    const { anon, drill } = await setup();
    await expect(anon.query(api.tools.browse, {})).rejects.toThrow(/sign in/);
    await expect(anon.query(api.tools.get, { toolId: drill })).rejects.toThrow(/sign in/);
    await expect(
      anon.mutation(api.tools.create, { name: "Saw", category: "Hand tools", condition: "Good", description: "x" }),
    ).rejects.toThrow(/sign in/);
    await expect(anon.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(2) })).rejects.toThrow(
      /sign in/,
    );
    expect(await anon.query(api.requests.mine, {})).toEqual([]);
  });
});

describe("users act only on their own things", () => {
  test("only the owner can edit or delete a tool", async () => {
    const { sam, priya, alex, drill } = await setup();
    const edit = { toolId: drill, name: "Mine now", category: "Garden" as const, condition: "Worn" as const, description: "x" };
    await expect(sam.mutation(api.tools.update, edit)).rejects.toThrow(/your own tools/);
    await expect(sam.mutation(api.tools.remove, { toolId: drill })).rejects.toThrow(/your own tools/);
    // Admins remove listings through the admin action, not by editing.
    await expect(alex.mutation(api.tools.update, edit)).rejects.toThrow(/your own tools/);
    await priya.mutation(api.tools.update, { ...edit, name: "Drill" });
  });

  test("only the lender approves, declines or marks returned; only the borrower cancels", async () => {
    const { sam, priya, mei, drill } = await setup();
    const req = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(2) });
    for (const fn of [api.requests.approve, api.requests.decline, api.requests.markReturned]) {
      await expect(sam.mutation(fn, { requestId: req })).rejects.toThrow(/Only the lender/);
      await expect(mei.mutation(fn, { requestId: req })).rejects.toThrow(/Only the lender/);
    }
    await expect(priya.mutation(api.requests.cancel, { requestId: req })).rejects.toThrow(/Only the borrower/);
    await expect(mei.mutation(api.requests.cancel, { requestId: req })).rejects.toThrow(/Only the borrower/);
    await priya.mutation(api.requests.approve, { requestId: req });
  });

  test("other people never see a request", async () => {
    const { sam, mei, drill } = await setup();
    await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(2) });
    expect(await mei.query(api.requests.mine, {})).toEqual([]);
    expect(await mei.query(api.requests.incoming, {})).toEqual([]);
  });

  test("emails are shared only after approval (rule 12)", async () => {
    const { sam, priya, drill } = await setup();
    const req = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(2) });
    expect((await sam.query(api.requests.mine, {}))[0].otherEmail).toBeNull();
    expect((await priya.query(api.requests.incoming, {}))[0].otherEmail).toBeNull();
    await priya.mutation(api.requests.approve, { requestId: req });
    expect((await sam.query(api.requests.mine, {}))[0].otherEmail).toBe("priya@example.com");
    expect((await priya.query(api.requests.incoming, {}))[0].otherEmail).toBe("sam@example.com");
  });
});

describe("admin", () => {
  test("only admins (from ADMIN_EMAILS) reach admin actions", async () => {
    const { sam, alex, drill, priya } = await setup();
    const priyaId = (await priya.query(api.users.me, {}))!._id;
    await expect(sam.query(api.admin.allLoans, {})).rejects.toThrow(/Admins only/);
    await expect(sam.query(api.admin.people, {})).rejects.toThrow(/Admins only/);
    await expect(sam.mutation(api.admin.removeListing, { toolId: drill, reason: "x" })).rejects.toThrow(/Admins only/);
    await expect(sam.mutation(api.admin.setTrusted, { userId: priyaId, trusted: true })).rejects.toThrow(/Admins only/);
    expect((await sam.query(api.users.me, {}))!.isAdmin).toBe(false);
    expect((await alex.query(api.users.me, {}))!.isAdmin).toBe(true);
    await alex.mutation(api.admin.setTrusted, { userId: priyaId, trusted: true });
    expect((await priya.query(api.users.me, {}))!.trustedLender).toBe(true);
  });

  test("removing a listing hides it, declines pending requests and keeps an active loan", async () => {
    const { t, sam, mei, alex, priya, drill } = await setup();
    const today = addDays(0);
    const active = await sam.mutation(api.requests.create, { toolId: drill, startDate: today, endDate: addDays(3) });
    await priya.mutation(api.requests.approve, { requestId: active });
    const later = await mei.mutation(api.requests.create, { toolId: drill, startDate: addDays(10), endDate: addDays(11) });
    await alex.mutation(api.admin.removeListing, { toolId: drill, reason: "Broken guard" });
    expect(await sam.query(api.tools.browse, {})).toEqual([]);
    await t.run(async (ctx) => {
      expect((await ctx.db.get(active))!.status).toBe("approved");
      expect((await ctx.db.get(later))!.status).toBe("declined");
    });
  });

  test("a token without a verified email can't sign up", async () => {
    const { t } = await setup();
    const unverified = t.withIdentity({ tokenIdentifier: "test|x", email: "alex@example.com", emailVerified: false });
    await expect(unverified.mutation(api.users.store, {})).rejects.toThrow(/verified email/);
  });
});
