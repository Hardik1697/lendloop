"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { errorText, shortDay } from "@/lib/format";

export default function ListingsPage() {
  const tools = useQuery(api.tools.mine);
  const remove = useMutation(api.tools.remove);
  const [confirm, setConfirm] = useState<Id<"tools"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const del = async (toolId: Id<"tools">) => {
    setError(null);
    try {
      await remove({ toolId });
      setConfirm(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <>
      <div className="spread">
        <div>
          <h1>My tools</h1>
          <p className="sub">{tools ? `${tools.length} tool${tools.length === 1 ? "" : "s"}` : " "}</p>
        </div>
        <Link className="btn primary big" href="/listings/new">
          + List a tool
        </Link>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="panel scroll">
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>Category</th>
              <th>Condition</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tools?.length === 0 ? (
              <tr>
                <td colSpan={5} className="empty">
                  You haven&apos;t listed anything yet.
                </td>
              </tr>
            ) : null}
            {tools?.map((t) => {
              const locked = t.onLoan || t.booked > 0;
              return (
                <tr key={t._id}>
                  <td>
                    <b>{t.name}</b>
                  </td>
                  <td>{t.category}</td>
                  <td data-label="Condition">{t.condition}</td>
                  <td>
                    {t.onLoan ? (
                      <span className={`st${t.overdue ? " bad" : ""}`}>
                        {t.overdue ? "Overdue" : "On loan"} · {t.borrower}, due {shortDay(t.until!)}
                      </span>
                    ) : (
                      <span className="st ok">Available</span>
                    )}
                    {t.pending ? (
                      <Link className="line2" href="/incoming">
                        {t.pending} request{t.pending === 1 ? "" : "s"} waiting ›
                      </Link>
                    ) : null}
                    {t.booked && !t.onLoan ? <span className="line2">Booked for later</span> : null}
                  </td>
                  <td className="actions">
                    {confirm === t._id ? (
                      <div className="row">
                        <span className="small">
                          {t.pending ? `Delete and decline ${t.pending} request${t.pending === 1 ? "" : "s"}?` : "Delete this tool?"}
                        </span>
                        <button className="btn primary" onClick={() => del(t._id)}>
                          Delete
                        </button>
                        <button className="btn" onClick={() => setConfirm(null)}>
                          Keep
                        </button>
                      </div>
                    ) : (
                      <div className="row">
                        <Link className="btn" href={`/listings/${t._id}/edit`}>
                          Edit
                        </Link>
                        <button
                          className="btn"
                          disabled={locked}
                          title={locked ? "Can't delete while on loan or booked" : undefined}
                          onClick={() => setConfirm(t._id)}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                    {locked ? <span className="line2">Can&apos;t delete while on loan or booked</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
