"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import type { Id } from "@convex/_generated/dataModel";
import { automationText, dateRange, errorText, shownEmail } from "@/lib/format";
import { History } from "./History";
import { Status } from "./Status";
import { Fragment } from "react";

type Row = FunctionReturnType<typeof api.requests.incoming>[number];

/** Requests from one side: "lender" (Incoming) or "borrower" (My requests). */
export function RequestTable({
  rows,
  side,
}: {
  rows: Row[] | Omit<Row, "overlapsWith">[] | undefined;
  side: "lender" | "borrower";
}) {
  const approve = useMutation(api.requests.approve);
  const decline = useMutation(api.requests.decline);
  const cancel = useMutation(api.requests.cancel);
  const returned = useMutation(api.requests.markReturned);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Id<"requests"> | null>(null);
  const [open, setOpen] = useState<Id<"requests"> | null>(null);

  const act = async (
    id: Id<"requests">,
    fn: (a: { requestId: Id<"requests"> }) => Promise<unknown>,
  ) => {
    setError(null);
    setBusy(id);
    try {
      await fn({ requestId: id });
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(null);
  };

  return (
    <>
      {error ? <p className="error">{error}</p> : null}
      <div className="panel scroll">
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>{side === "lender" ? "Borrower" : "Lender"}</th>
              <th>Dates</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows?.length === 0 ? (
              <tr>
                <td colSpan={5} className="empty">
                  {side === "lender"
                    ? "No one has asked to borrow your tools yet."
                    : "You haven't asked to borrow anything yet."}
                </td>
              </tr>
            ) : null}
            {rows?.map((r) => {
              const note =
                "overlapsWith" in r && r.overlapsWith
                  ? `Overlaps ${r.overlapsWith}'s request. Approving declines it.`
                  : null;
              const auto = automationText(r.automation);
              return (
                <Fragment key={r._id}>
                  <tr>
                    <td>
                      <b>{r.toolName}</b>
                      {note ? <span className="line2">{note}</span> : null}
                      {auto ? <span className="line2">{auto}</span> : null}
                      <button
                        className="link"
                        style={{ display: "block" }}
                        aria-expanded={open === r._id}
                        onClick={() => setOpen(open === r._id ? null : r._id)}
                      >
                        {open === r._id ? "Hide history" : "History"}
                      </button>
                    </td>
                    <td data-label={side === "lender" ? "Borrower" : "Lender"}>
                      {r.other}
                      {r.otherEmail ? (
                        <span className="line2">{shownEmail(r.otherEmail)}</span>
                      ) : null}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {dateRange(r.startDate, r.endDate)}
                    </td>
                    <td>
                      <Status state={r.state} />
                      {r.closedReason ? (
                        <span className="line2">{r.closedReason}</span>
                      ) : null}
                    </td>
                    <td className="actions">
                      <div className="row">
                        {r.canDecide ? (
                          <>
                            <button
                              className="btn primary"
                              disabled={busy === r._id}
                              onClick={() => act(r._id, approve)}
                            >
                              Approve
                            </button>
                            <button
                              className="btn"
                              disabled={busy === r._id}
                              onClick={() => act(r._id, decline)}
                            >
                              Decline
                            </button>
                          </>
                        ) : null}
                        {r.canReturn ? (
                          <button
                            className="btn"
                            disabled={busy === r._id}
                            onClick={() => act(r._id, returned)}
                          >
                            Mark returned
                          </button>
                        ) : null}
                        {r.canCancel ? (
                          <button
                            className="btn"
                            disabled={busy === r._id}
                            onClick={() => act(r._id, cancel)}
                          >
                            Cancel
                          </button>
                        ) : null}
                        {side === "borrower" && r.state === "overdue" ? (
                          <span className="small muted">
                            Return to {r.other}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                  {open === r._id ? (
                    <tr className="history-row">
                      <td colSpan={5}>
                        <History requestId={r._id} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
