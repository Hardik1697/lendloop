"use client";

import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ago } from "@/lib/format";

/** A request's timeline: status changes, notices and reminders. */
export function History({ requestId }: { requestId: Id<"requests"> }) {
  const items = useQuery(api.requests.activity, { requestId });
  if (!items) return <p className="muted small">Loading…</p>;
  return (
    <ol className="history">
      {items.map((it, i) => (
        <li key={i} className={it.tone === "bad" ? "bad" : undefined}>
          <span>{it.text}</span>
          <span className="muted small">{ago(it.at)}</span>
        </li>
      ))}
    </ol>
  );
}
