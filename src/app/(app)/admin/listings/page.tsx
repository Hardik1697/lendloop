"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { AdminFrame, useIsAdmin } from "@/components/AdminFrame";
import { errorText } from "@/lib/format";

export default function AdminListingsPage() {
  const isAdmin = useIsAdmin();
  const listings = useQuery(api.admin.allListings, isAdmin ? {} : "skip");
  const removeListing = useMutation(api.admin.removeListing);
  const [open, setOpen] = useState<Id<"tools"> | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const live = listings?.filter((l) => !l.removed).length ?? 0;

  const remove = async (toolId: Id<"tools">) => {
    setError(null);
    try {
      await removeListing({ toolId, reason });
      setOpen(null);
      setReason("");
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <AdminFrame sub={listings ? `${live} listings · ${(listings.length ?? 0) - live} removed` : undefined}>
      {error ? <p className="error">{error}</p> : null}
      <div className="panel scroll">
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>Category</th>
              <th>Owner</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {listings?.map((l) => (
              <tr key={l._id}>
                <td>
                  <b>{l.name}</b>
                </td>
                <td>{l.category}</td>
                <td data-label="Owner">{l.owner}</td>
                <td>
                  {l.removed ? <span className="st bad">Removed</span> : <span className="st ok">Listed</span>}
                  {l.removedReason ? <span className="line2">{l.removedReason}</span> : null}
                </td>
                <td className="actions">
                  {l.removed ? null : open === l._id ? (
                    <div className="row">
                      <label className="sr-only" htmlFor={`r-${l._id}`}>
                        Reason ({l.owner} sees this)
                      </label>
                      <input
                        id={`r-${l._id}`}
                        className="input"
                        placeholder={`Reason (${l.owner} sees this)`}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        style={{ width: 260 }}
                      />
                      <button className="btn primary" disabled={!reason.trim()} onClick={() => remove(l._id)}>
                        Remove
                      </button>
                      <button className="btn" onClick={() => setOpen(null)}>
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button className="btn" onClick={() => setOpen(l._id)}>
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ marginTop: 16 }}>
        Removing declines waiting requests. A loan already under way runs until it&apos;s returned.
      </p>
    </AdminFrame>
  );
}
