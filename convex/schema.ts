import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { CATEGORIES, CONDITIONS, REQUEST_STATUSES } from "./lib/rules";

export const category = v.union(...CATEGORIES.map((c) => v.literal(c)));
export const condition = v.union(...CONDITIONS.map((c) => v.literal(c)));
export const requestStatus = v.union(...REQUEST_STATUSES.map((s) => v.literal(s)));

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    email: v.string(),
    firstName: v.string(),
    lastName: v.optional(v.string()),
    trustedLender: v.boolean(),
    emailNotices: v.boolean(),
    // A Discord or Slack webhook link. A secret: never sent back to the browser in full.
    chatWebhook: v.optional(v.object({ type: v.union(v.literal("discord"), v.literal("slack")), url: v.string() })),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
    // Hidden, never erased, so loan history stays intact (rule 5).
    deletedAt: v.optional(v.number()),
    removedAt: v.optional(v.number()),
    removedReason: v.optional(v.string()),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"]),

  requests: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    lenderId: v.id("users"),
    startDate: v.string(), // YYYY-MM-DD in the app timezone
    endDate: v.string(),
    status: requestStatus,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    closedReason: v.optional(v.string()),
  })
    .index("by_tool", ["toolId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_status", ["status"]),

  // Notices waiting to go to n8n. Retried with backoff; failures stay visible.
  outbox: defineTable({
    event: v.string(),
    recipientId: v.id("users"),
    requestId: v.optional(v.id("requests")),
    payload: v.any(),
    status: v.union(v.literal("pending"), v.literal("sent"), v.literal("failed")),
    tries: v.number(),
    nextTryAt: v.number(),
    lastError: v.optional(v.string()),
  })
    .index("by_status", ["status", "nextTryAt"])
    .index("by_request", ["requestId"]),

  // In-app inbox, written back by n8n. `key` makes each write-back happen once
  // ("outbox:<id>" or "reminder:<requestId>:<day>").
  notices: defineTable({
    userId: v.id("users"),
    key: v.string(),
    text: v.string(),
    requestId: v.optional(v.id("requests")),
    readAt: v.optional(v.number()),
  })
    .index("by_user", ["userId"])
    .index("by_key", ["key"]),

  // One overdue reminder per loan per day (rule 15). The pair is the idempotency key.
  reminders: defineTable({
    requestId: v.id("requests"),
    day: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    error: v.optional(v.string()),
  }).index("by_request_day", ["requestId", "day"]),

  // Failed n8n runs reported by the error workflow, so nothing fails silently.
  automationRuns: defineTable({
    runKey: v.string(),
    workflow: v.string(),
    status: v.union(v.literal("ok"), v.literal("error")),
    error: v.optional(v.string()),
    requestId: v.optional(v.id("requests")),
  }).index("by_run_key", ["runKey"]),
});
