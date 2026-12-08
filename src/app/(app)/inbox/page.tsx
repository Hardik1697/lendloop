"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { ago } from "@/lib/format";

export default function InboxPage() {
  const notices = useQuery(api.notices.mine);
  const markAllRead = useMutation(api.notices.markAllRead);
  const unread = notices?.filter((n) => !n.read).length ?? 0;
  return (
    <div style={{ maxWidth: 720 }}>
      <div className="spread">
        <div>
          <h1>Inbox</h1>
          <p className="sub">{notices ? (unread ? `${unread} new` : "All caught up") : " "}</p>
        </div>
        {unread ? (
          <button className="btn" onClick={() => markAllRead()}>
            Mark all read
          </button>
        ) : null}
      </div>
      <div style={{ borderTop: "1px solid var(--line)" }}>
        {notices?.length === 0 ? <p className="empty">Notices about your requests and loans show up here.</p> : null}
        {notices?.map((n) => (
          <div key={n._id} className={`notice${n.read ? "" : " unread"}`}>
            {n.read ? n.text : <b>{n.text}</b>}
            <div className="muted small">{ago(n.at)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
