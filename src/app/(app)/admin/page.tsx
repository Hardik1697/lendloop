"use client";

import { useMutation, useQuery } from "convex/react";
import { Fragment, useState } from "react";
import type { Id } from "@convex/_generated/dataModel";
import { History } from "@/components/History";
import { api } from "@convex/_generated/api";
import { AdminFrame, useIsAdmin } from "@/components/AdminFrame";
import { Status } from "@/components/Status";
import { automationText, dateRange, errorText } from "@/lib/format";

const FILTERS = [
  ["all", "All"],
  ["pending", "Waiting"],
  ["on_loan", "On loan"],
  ["overdue", "Overdue"],
  ["returned", "Returned"],
  ["failed", "Notice failed"],
] as const;

export default function AdminLoansPage() {
  const isAdmin = useIsAdmin();
  const loans = useQuery(api.admin.allLoans, isAdmin ? {} : "skip");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [open, setOpen] = useState<Id<"requests"> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const retry = useMutation(api.admin.retryNotice);
  const doRetry = async (outboxId: Id<"outbox">) => {
    setError(null);
    try {
      await retry({ outboxId });
    } catch (e) {
      setError(errorText(e));
    }
  };
  const count = (s: string) => loans?.filter((l) => l.state === s).length ?? 0;
  const failed = loans?.filter((l) => l.failedNotice).length ?? 0;
  const shown = loans?.filter((l) =>
    filter === "all"
      ? true
      : filter === "failed"
        ? !!l.failedNotice
        : l.state === filter,
  );
  return (
    <AdminFrame
      sub={
        loans
          ? `${count("on_loan")} on loan · ${count("overdue")} overdue · ${failed} notice${failed === 1 ? "" : "s"} failed`
          : undefined
      }
    >
      <div className="filters" role="group" aria-label="Filter loans">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            className={`btn${filter === key ? " primary" : ""}`}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="panel scroll">
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>Lender</th>
              <th>Borrower</th>
              <th>Dates</th>
              <th>Status</th>
              <th>Automation</th>
            </tr>
          </thead>
          <tbody>
            {shown?.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty">
                  Nothing here.
                </td>
              </tr>
            ) : null}
            {shown?.map((l) => (
              <Fragment key={l._id}>
                <tr>
                  <td className="nowrap">
                    <b>{l.toolName}</b>
                    <button
                      className="link"
                      style={{ display: "block" }}
                      aria-expanded={open === l._id}
                      onClick={() => setOpen(open === l._id ? null : l._id)}
                    >
                      {open === l._id ? "Hide history" : "History"}
                    </button>
                  </td>
                  <td data-label="Lender" className="nowrap">{l.lender}</td>
                  <td data-label="Borrower" className="nowrap">{l.borrower}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {dateRange(l.startDate, l.endDate)}
                  </td>
                  <td>
                    <Status state={l.state} />
                  </td>
                  <td className="small nowrap">
                    {l.failedNotice ? (
                      <div className="row" style={{ flexWrap: "nowrap" }}>
                        <span className="st bad" title={l.failedNotice.error}>
                          Notice failed
                        </span>
                        <button
                          className="btn"
                          onClick={() => doRetry(l.failedNotice!.id)}
                        >
                          Retry
                        </button>
                      </div>
                    ) : (
                      (automationText(l.automation) ?? <span className="none">—</span>)
                    )}
                    {l.failedNotice ? (
                      <span className="line2">{l.failedNotice.error}</span>
                    ) : null}
                  </td>
                </tr>
                {open === l._id ? (
                  <tr className="history-row">
                    <td colSpan={6}>
                      <History requestId={l._id} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </AdminFrame>
  );
}
