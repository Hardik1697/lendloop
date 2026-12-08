"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { AdminFrame, useIsAdmin } from "@/components/AdminFrame";
import { shownEmail } from "@/lib/format";

export default function AdminPeoplePage() {
  const isAdmin = useIsAdmin();
  const people = useQuery(api.admin.people, isAdmin ? {} : "skip");
  const setTrusted = useMutation(api.admin.setTrusted);
  return (
    <AdminFrame sub={people ? `${people.length} people` : undefined}>
      <div className="panel scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Tools</th>
              <th>Trusted lender</th>
            </tr>
          </thead>
          <tbody>
            {people?.map((p) => (
              <tr key={p._id}>
                <td>
                  <b>{p.name}</b>
                </td>
                <td>{shownEmail(p.email)}</td>
                <td data-label="Role">{p.isAdmin ? "Admin" : "User"}</td>
                <td data-label="Tools">{p.tools}</td>
                <td data-label="Trusted lender">
                  <label className="check">
                    <input type="checkbox" checked={p.trustedLender} onChange={(e) => setTrusted({ userId: p._id, trusted: e.target.checked })} />
                    {p.trustedLender ? "Trusted" : "Not yet"}
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ marginTop: 16 }}>
        Admins come from the ADMIN_EMAILS server setting. The Trusted badge shows to signed-in neighbours only, never on the public page.
      </p>
    </AdminFrame>
  );
}
