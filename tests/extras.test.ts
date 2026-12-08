import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { parseChatWebhook } from "../convex/lib/chat";
import { addDays, setup } from "./setup";

describe("Discord / Slack links", () => {
  test("only real Discord or Slack webhook links are accepted", () => {
    expect(parseChatWebhook("https://discord.com/api/webhooks/1/abc")).toEqual({ type: "discord", url: "https://discord.com/api/webhooks/1/abc" });
    expect(parseChatWebhook(" https://hooks.slack.com/services/T/B/x ").type).toBe("slack");
    for (const bad of [
      "http://discord.com/api/webhooks/1/a", // not https
      "https://discord.com.evil.com/api/webhooks/1", // look-alike host
      "https://169.254.169.254/api/webhooks/1", // internal address
      "https://discord.com:8443/api/webhooks/1", // odd port
      "https://user:pw@discord.com/api/webhooks/1", // credentials
      "https://discord.com/channels/1", // not a webhook path
      "https://hooks.slack.com/services/x?redirect=http://10.0.0.1", // query string
      "not a link",
    ]) {
      expect(() => parseChatWebhook(bad), bad).toThrow();
    }
  });

  test("the link is stored but never sent back to the browser in full", async () => {
    const { sam } = await setup();
    await sam.mutation(api.users.setChatWebhook, { url: "https://discord.com/api/webhooks/1/secretpart" });
    const me = (await sam.query(api.users.me, {}))!;
    expect(me.chat).toEqual({ type: "discord", ending: "part" });
    expect(JSON.stringify(me)).not.toContain("secretpart");
    await sam.mutation(api.users.setChatWebhook, { url: null });
    expect((await sam.query(api.users.me, {}))!.chat).toBeNull();
  });

  test("notices carry the chat link only for people who set one", async () => {
    const { t, sam, priya, drill } = await setup();
    await priya.mutation(api.users.setChatWebhook, { url: "https://hooks.slack.com/services/T/B/x" });
    const r = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(1) });
    await priya.mutation(api.requests.approve, { requestId: r });
    await t.run(async (ctx) => {
      const [toPriya, toSam] = await ctx.db.query("outbox").collect();
      expect(toPriya.payload.chat).toEqual({ type: "slack", url: "https://hooks.slack.com/services/T/B/x" });
      expect(toSam.payload.chat).toBeUndefined();
    });
  });

  test("a failed chat post is logged without failing the notice", async () => {
    const { t, sam, drill } = await setup();
    await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(1) });
    const outboxId = await t.run(async (ctx) => (await ctx.db.query("outbox").first())!._id);
    await t.mutation(internal.n8n.recordRun, { runKey: "chat-1", workflow: "w", error: "ENOTFOUND", outboxId, channel: "chat" });
    expect((await t.run(async (ctx) => (await ctx.db.get(outboxId))!)).status).toBe("pending");
  });
});

describe("admin retry", () => {
  test("only an admin can retry, and only a failed notice", async () => {
    const { t, sam, alex, drill } = await setup();
    await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(1) });
    const id = await t.run(async (ctx) => (await ctx.db.query("outbox").first())!._id);
    await expect(alex.mutation(api.admin.retryNotice, { outboxId: id })).rejects.toThrow(/Only failed/);
    await t.run(async (ctx) => ctx.db.patch(id, { status: "failed", tries: 5, lastError: "SMTP down" }));
    const loans = await alex.query(api.admin.allLoans, {});
    expect(loans[0].failedNotice).toEqual({ id, error: "SMTP down" });
    await expect(sam.mutation(api.admin.retryNotice, { outboxId: id })).rejects.toThrow(/Admins only/);
    await alex.mutation(api.admin.retryNotice, { outboxId: id });
    expect(await t.run(async (ctx) => (await ctx.db.get(id))!)).toMatchObject({ status: "pending", tries: 0 });
  });
});

describe("loan history", () => {
  test("shows each step to the lender, the borrower and admins, and no one else", async () => {
    const { sam, priya, mei, alex, drill } = await setup();
    const r = await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(2) });
    await priya.mutation(api.requests.approve, { requestId: r });
    await sam.mutation(api.requests.cancel, { requestId: r });
    const texts = (await sam.query(api.requests.activity, { requestId: r })).map((i) => i.text);
    expect(texts).toEqual(["Request sent · notice waiting", "Approved · notice waiting", "Cancelled by the borrower · notice waiting"]);
    expect(await priya.query(api.requests.activity, { requestId: r })).toHaveLength(3);
    expect(await alex.query(api.requests.activity, { requestId: r })).toHaveLength(3);
    await expect(mei.query(api.requests.activity, { requestId: r })).rejects.toThrow(/not found/);
  });
});
