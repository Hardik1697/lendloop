"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { errorText, shownEmail } from "@/lib/format";

export default function NoticeSettingsPage() {
  const me = useQuery(api.users.me);
  const setEmail = useMutation(api.users.setEmailNotices);
  const setChat = useMutation(api.users.setChatWebhook);
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!me) return null;
  const saveChat = async (url: string | null) => {
    setError(null);
    try {
      await setChat({ url });
      setLink("");
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <div style={{ maxWidth: 720 }}>
      <h1>Settings</h1>
      <p className="sub">Where we tell you about requests and reminders</p>
      <div className="panel pad" style={{ marginBottom: 16 }}>
        <div className="spread">
          <div>
            <h2 style={{ margin: 0 }}>In-app inbox</h2>
            <span className="muted small">Always on</span>
          </div>
          <span className="st ok">On</span>
        </div>
      </div>
      <div className="panel pad">
        <div className="spread">
          <div>
            <h2 style={{ margin: 0 }}>Email</h2>
            <span className="muted small">{shownEmail(me.email)}</span>
          </div>
          <label className="check">
            <input type="checkbox" checked={me.emailNotices} onChange={(e) => setEmail({ on: e.target.checked })} />
            Send me emails
          </label>
        </div>
      </div>
      <div className="panel pad" style={{ marginTop: 16 }}>
        <h2 style={{ margin: 0 }}>Discord or Slack</h2>
        <p className="muted small" style={{ margin: "4px 0 12px" }}>
          Paste a channel webhook link and we&apos;ll post your notices there too. Treat the link like a password.
        </p>
        {error ? <p className="error">{error}</p> : null}
        {me.chat ? (
          <div className="spread">
            <span>
              Connected: {me.chat.type === "discord" ? "Discord" : "Slack"} webhook ending …{me.chat.ending}
            </span>
            <button className="btn" onClick={() => saveChat(null)}>
              Remove
            </button>
          </div>
        ) : (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              saveChat(link);
            }}
          >
            <label className="sr-only" htmlFor="chat">
              Webhook link
            </label>
            <input
              id="chat"
              className="input"
              style={{ flex: "1 1 320px" }}
              placeholder="https://discord.com/api/webhooks/…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              autoComplete="off"
            />
            <button className="btn primary" disabled={!link.trim()}>
              Save
            </button>
          </form>
        )}
      </div>
      <p className="muted small" style={{ marginTop: 20 }}>
        Your name, email and password are managed by Clerk (Sign out, then sign in to change accounts).
      </p>
    </div>
  );
}
