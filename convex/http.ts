import { httpRouter } from "convex/server";
import { httpAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { verify } from "./lib/hmac";
import type { Id } from "./_generated/dataModel";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Every n8n → Convex call must carry a fresh HMAC signature over method, path and body. */
function signed(handler: (ctx: ActionCtx, body: unknown) => Promise<Response>) {
  return httpAction(async (ctx, req) => {
    const text = await req.text();
    const ok = await verify(process.env.N8N_TO_APP_SECRET ?? "", {
      timestamp: req.headers.get("X-LendLoop-Timestamp"),
      signature: req.headers.get("X-LendLoop-Signature"),
      method: req.method,
      path: new URL(req.url).pathname,
      body: text,
    });
    if (!ok) return json(401, { error: "bad signature" });
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        return json(400, { error: "invalid JSON" });
      }
    }
    try {
      return await handler(ctx, body);
    } catch {
      return json(400, { error: "invalid request" });
    }
  });
}

const http = httpRouter();

http.route({
  path: "/n8n/notice-delivered",
  method: "POST",
  handler: signed(async (ctx, body) => {
    const { outboxId, email } = body as { outboxId: string; email: "sent" | "skipped" };
    const result = await ctx.runMutation(internal.n8n.noticeDelivered, { outboxId: outboxId as Id<"outbox">, email });
    return json(200, { result });
  }),
});

http.route({
  path: "/n8n/overdue",
  method: "GET",
  handler: signed(async (ctx) => json(200, { loans: await ctx.runQuery(internal.n8n.overdue, {}) })),
});

http.route({
  path: "/n8n/reminders",
  method: "POST",
  handler: signed(async (ctx, body) => {
    const b = body as { requestId: string; day: string; status: "sent" | "failed"; error?: string };
    const result = await ctx.runMutation(internal.n8n.recordReminder, {
      requestId: b.requestId as Id<"requests">,
      day: b.day,
      status: b.status,
      error: b.error,
    });
    return json(200, { result });
  }),
});

http.route({
  path: "/n8n/automation-runs",
  method: "POST",
  handler: signed(async (ctx, body) => {
    const b = body as { runKey: string; workflow: string; error: string; outboxId?: string; channel?: string };
    const result = await ctx.runMutation(internal.n8n.recordRun, {
      runKey: String(b.runKey),
      workflow: String(b.workflow),
      error: String(b.error),
      outboxId: b.outboxId ? String(b.outboxId) : undefined,
      channel: b.channel === "chat" ? "chat" : b.channel === "email" ? "email" : undefined,
    });
    return json(200, { result });
  }),
});

export default http;
