"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { dayCount, MAX_LOAN_DAYS } from "@convex/lib/rules";
import { dateRange, errorText, shortDay } from "@/lib/format";
import { Trusted } from "@/components/Status";

const DOW = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

export default function ToolPage() {
  const { id } = useParams<{ id: string }>();
  const tool = useQuery(api.tools.get, { toolId: id as Id<"tools"> });
  const ask = useMutation(api.requests.create);
  const router = useRouter();
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (tool === undefined) return <p className="muted">Loading…</p>;
  if (tool === null)
    return (
      <>
        <h1>Tool not found</h1>
        <p className="sub">It may have been removed.</p>
        <Link className="btn" href="/browse">
          Back to browse
        </Link>
      </>
    );

  const taken = (d: string) => tool.taken.some((r) => r.start <= d && d <= r.end);
  const [ty, tm] = tool.today.split("-").map(Number);
  const first = new Date(Date.UTC(ty, tm - 1 + offset, 1));
  const y = first.getUTCFullYear();
  const m = first.getUTCMonth();
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const monthName = first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

  const pick = (d: string) => {
    setError(null);
    if (!start || end || d < start) {
      setStart(d);
      setEnd(null);
      return;
    }
    if (dayCount(start, d) > MAX_LOAN_DAYS) return setError(`Loans can be at most ${MAX_LOAN_DAYS} days.`);
    for (let x = start; x <= d; x = iso(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8) + 1)) {
      if (taken(x)) return setError("Your dates run into a booked day. Pick a shorter range.");
    }
    setEnd(d);
  };

  const send = async () => {
    if (!start) return;
    setBusy(true);
    try {
      await ask({ toolId: tool._id, startDate: start, endDate: end ?? start });
      router.push("/requests");
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const chosenEnd = end ?? start;
  return (
    <>
      <Link href="/browse" className="muted">
        ‹ Back to browse
      </Link>
      <div className="two" style={{ marginTop: 20 }}>
        <div>
          <h1>{tool.name}</h1>
          <p className="sub">
            {tool.category} · Condition: {tool.condition}
          </p>
          <p style={{ fontSize: 18, maxWidth: 620 }}>{tool.description}</p>
          <div className="panel pad" style={{ maxWidth: 620, marginTop: 24 }}>
            <h2>Lender</h2>
            <p style={{ margin: 0 }}>
              {tool.isMine ? "You" : tool.lender}
              {tool.trusted ? <Trusted label="Trusted lender" /> : null}
            </p>
            {!tool.isMine ? (
              <p className="muted small" style={{ margin: "6px 0 0" }}>
                You&apos;ll see their email once they approve your request.
              </p>
            ) : null}
          </div>
        </div>
        {tool.isMine ? (
          <div className="panel pad">
            <h2>This is your tool</h2>
            <Link className="btn" href={`/listings/${tool._id}/edit`}>
              Edit
            </Link>
          </div>
        ) : (
          <div className="panel pad">
            <h2>Request to borrow</h2>
            {tool.onLoan ? <p className="muted small">On loan until {shortDay(tool.until!)}. You can ask for later dates.</p> : null}
            <div className="cal-head">
              <button className="btn" aria-label="Previous month" disabled={offset === 0} onClick={() => setOffset(offset - 1)}>
                ‹
              </button>
              <b>{monthName}</b>
              <button className="btn" aria-label="Next month" disabled={offset >= 5} onClick={() => setOffset(offset + 1)}>
                ›
              </button>
            </div>
            <div className="cal" role="group" aria-label="Pick dates">
              {DOW.map((d) => (
                <span key={d} className="dow">
                  {d}
                </span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`b${i}`} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const d = iso(y, m, i + 1);
                const isTaken = taken(d);
                const isEnd = d === start || d === chosenEnd;
                const isIn = !!start && !!chosenEnd && d > start && d < chosenEnd;
                return (
                  <button
                    key={d}
                    disabled={d < tool.today || isTaken}
                    className={`${isTaken ? "taken" : ""} ${isEnd ? "end" : isIn ? "in" : ""}`}
                    aria-pressed={isEnd || isIn}
                    aria-label={`${shortDay(d)}${isTaken ? ", booked" : ""}`}
                    onClick={() => pick(d)}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <p className="muted small">Struck out = already booked. Up to {MAX_LOAN_DAYS} days.</p>
            {error ? <p className="error">{error}</p> : null}
            <p style={{ fontSize: 18, margin: "16px 0" }}>
              {start ? (
                <>
                  <b>{dateRange(start, chosenEnd!)}</b> · {dayCount(start, chosenEnd!)} day{start === chosenEnd ? "" : "s"}
                </>
              ) : (
                <span className="muted">Tap a start day, then an end day.</span>
              )}
            </p>
            <button className="btn primary big" style={{ width: "100%" }} disabled={!start || busy} onClick={send}>
              {busy ? "Sending…" : "Send request"}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
