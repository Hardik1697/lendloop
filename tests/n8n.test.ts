import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import { sign, signedText } from "../convex/lib/hmac";
import { addDays, setup } from "./setup";

const SECRET = "n8n-to-app-test-secret";

async function call(t: Awaited<ReturnType<typeof setup>>["t"], method: "GET" | "POST", path: string, body?: unknown, secret = SECRET) {
  const text = body === undefined ? "" : JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = await sign(secret, signedText(ts, method, path, text));
  const res = await t.fetch(path, {
    method,
    headers: { "X-LendLoop-Timestamp": ts, "X-LendLoop-Signature": signature, "Content-Type": "application/json" },
    body: method === "POST" ? text : undefined,
  });
  return { status: res.status, json: await res.json() };
}

async function withOverdueLoan() {
  process.env.N8N_TO_APP_SECRET = SECRET;
  const s = await setup();
  const requestId = await s.t.run(async (ctx) => {
    const tool = (await ctx.db.get(s.drill))!;
    const sam = (await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", "sam@example.com")).unique())!;
    return await ctx.db.insert("requests", {
      toolId: s.drill,
      borrowerId: sam._id,
      lenderId: tool.ownerId,
      startDate: addDays(-5),
      endDate: addDays(-2),
      status: "approved",
    });
  });
  return { ...s, requestId };
}

describe("n8n → Convex endpoints", () => {
  test("unsigned, wrongly signed or replayed calls are refused", async () => {
    const { t } = await withOverdueLoan();
    expect((await t.fetch("/n8n/overdue", { method: "GET" })).status).toBe(401);
    expect((await call(t, "GET", "/n8n/overdue", undefined, "wrong")).status).toBe(401);
    const old = String(Math.floor(Date.now() / 1000) - 3600);
    const sig = await sign(SECRET, signedText(old, "GET", "/n8n/overdue", ""));
    const res = await t.fetch("/n8n/overdue", { method: "GET", headers: { "X-LendLoop-Timestamp": old, "X-LendLoop-Signature": sig } });
    expect(res.status).toBe(401);
  });

  test("overdue list holds only what a reminder needs", async () => {
    const { t, requestId } = await withOverdueLoan();
    const { status, json } = await call(t, "GET", "/n8n/overdue");
    expect(status).toBe(200);
    expect(json.loans).toHaveLength(1);
    expect(Object.keys(json.loans[0]).sort()).toEqual(["day", "message", "requestId", "to"]);
    expect(json.loans[0]).toMatchObject({ requestId, to: { firstName: "Sam", email: "sam@example.com" } });
  });

  test("a retried reminder write-back records once and leaves one inbox notice", async () => {
    const { t, sam, requestId } = await withOverdueLoan();
    const day = addDays(0);
    expect((await call(t, "POST", "/n8n/reminders", { requestId, day, status: "sent" })).json.result).toBe("ok");
    expect((await call(t, "POST", "/n8n/reminders", { requestId, day, status: "sent" })).json.result).toBe("duplicate");
    expect(await sam.query(api.notices.mine, {})).toHaveLength(1);
    expect((await call(t, "GET", "/n8n/overdue")).json.loans).toHaveLength(0);
    const [row] = await sam.query(api.requests.mine, {});
    expect(row.automation.reminder).toMatchObject({ status: "sent", count: 1 });
  });

  test("a failed reminder can be retried the same day", async () => {
    const { t, requestId } = await withOverdueLoan();
    const day = addDays(0);
    await call(t, "POST", "/n8n/reminders", { requestId, day, status: "failed", error: "SMTP down" });
    expect((await call(t, "GET", "/n8n/overdue")).json.loans).toHaveLength(1);
    expect((await call(t, "POST", "/n8n/reminders", { requestId, day, status: "sent" })).json.result).toBe("ok");
  });

  test("notice write-back is idempotent on the outbox id", async () => {
    const { t, sam, priya, drill } = await withOverdueLoan();
    await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(1) });
    const outboxId = await t.run(async (ctx) => (await ctx.db.query("outbox").first())!._id);
    expect((await call(t, "POST", "/n8n/notice-delivered", { outboxId, email: "sent" })).json.result).toBe("ok");
    expect((await call(t, "POST", "/n8n/notice-delivered", { outboxId, email: "sent" })).json.result).toBe("duplicate");
    const inbox = await priya.query(api.notices.mine, {});
    expect(inbox).toHaveLength(1);
    expect(inbox[0].text).toMatch(/Sam asked to borrow your Cordless drill/);
  });

  test("error workflow reports are stored once and mark the notice failed", async () => {
    const { t, sam, drill } = await withOverdueLoan();
    await sam.mutation(api.requests.create, { toolId: drill, startDate: addDays(1), endDate: addDays(1) });
    const outboxId = await t.run(async (ctx) => (await ctx.db.query("outbox").first())!._id);
    const report = { runKey: "exec-42", workflow: "Request notification", error: "SMTP timeout", outboxId };
    expect((await call(t, "POST", "/n8n/automation-runs", report)).json.result).toBe("ok");
    expect((await call(t, "POST", "/n8n/automation-runs", report)).json.result).toBe("duplicate");
    await t.run(async (ctx) => {
      expect((await ctx.db.get(outboxId))!.status).toBe("failed");
      expect(await ctx.db.query("automationRuns").collect()).toHaveLength(1);
    });
  });

  test("bad input gets a 400, not a crash", async () => {
    const { t } = await withOverdueLoan();
    expect((await call(t, "POST", "/n8n/reminders", { requestId: "nope", day: "x", status: "sent" })).status).toBe(400);
  });
});
