import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";

export type NoticeEvent =
  | "request_created"
  | "request_approved"
  | "request_declined"
  | "request_cancelled"
  | "loan_returned"
  | "listing_removed";

const fmt = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export function dateRange(start: string, end: string): string {
  return start === end ? fmt(start) : `${fmt(start)} – ${fmt(end)}`;
}

/**
 * Queue a notice for n8n. The payload holds only what the message needs:
 * no ids of other users, no addresses beyond the recipient's own.
 */
export async function enqueue(
  ctx: MutationCtx,
  n: { event: NoticeEvent; recipient: Doc<"users">; message: string; request?: Id<"requests"> },
) {
  await ctx.db.insert("outbox", {
    event: n.event,
    recipientId: n.recipient._id,
    requestId: n.request,
    payload: {
      event: n.event,
      to: { firstName: n.recipient.firstName, email: n.recipient.emailNotices ? n.recipient.email : null },
      message: n.message,
      ...(n.recipient.chatWebhook ? { chat: n.recipient.chatWebhook } : {}),
    },
    status: "pending",
    tries: 0,
    nextTryAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.outbox.deliver, {});
}

/** Notices for a request's status change, sent to the other party. */
export async function noticeForRequest(
  ctx: MutationCtx,
  request: Doc<"requests">,
  event: Exclude<NoticeEvent, "listing_removed">,
  reason?: string,
) {
  const [tool, lender, borrower] = await Promise.all([
    ctx.db.get(request.toolId),
    ctx.db.get(request.lenderId),
    ctx.db.get(request.borrowerId),
  ]);
  if (!tool || !lender || !borrower) return;
  const dates = dateRange(request.startDate, request.endDate);
  const why = reason ? ` ${reason}` : "";
  const byEvent = {
    request_created: [lender, `${borrower.firstName} asked to borrow your ${tool.name}, ${dates}.`],
    request_approved: [borrower, `${lender.firstName} approved your request for the ${tool.name}, ${dates}.`],
    request_declined: [borrower, `Your request for the ${tool.name}, ${dates}, was declined.${why}`],
    request_cancelled: [lender, `${borrower.firstName} cancelled their request for your ${tool.name}, ${dates}.`],
    loan_returned: [borrower, `${lender.firstName} marked the ${tool.name} as returned. Thanks for bringing it back.`],
  } as const;
  const [recipient, message] = byEvent[event];
  await enqueue(ctx, { event, recipient, message, request: request._id });
}
