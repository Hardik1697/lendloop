"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { CATEGORIES, type Category } from "@convex/lib/rules";
import { dateRange, shortDay } from "@/lib/format";
import { Trusted } from "@/components/Status";

export default function BrowsePage() {
  const [category, setCategory] = useState<Category | "">("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const tools = useQuery(api.tools.browse, { category: category || undefined, availableOnly });

  return (
    <>
      <h1>Browse tools</h1>
      <p className="sub">{tools ? `${tools.length} tools from your neighbours` : " "}</p>
      <div className="filters">
        <label className="sr-only" htmlFor="cat">
          Category
        </label>
        <select id="cat" className="input" value={category} onChange={(e) => setCategory(e.target.value as Category | "")}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} />
          Available only
        </label>
      </div>
      <div className="panel scroll">
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>Category</th>
              <th>Condition</th>
              <th>Lender</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tools?.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty">
                  No tools match. Try another category.
                </td>
              </tr>
            ) : null}
            {tools?.map((t) => (
              <tr key={t._id}>
                <td className="nowrap">
                  <b>{t.name}</b>
                </td>
                <td className="nowrap">{t.category}</td>
                <td data-label="Condition">{t.condition}</td>
                <td data-label="Lender" className="nowrap">
                  {t.isMine ? "You" : t.lender}
                  {t.trusted ? <Trusted /> : null}
                </td>
                <td>
                  {t.status.onLoan ? (
                    <span className="st">On loan until {shortDay(t.status.until!)}</span>
                  ) : (
                    <>
                      <span className="st ok">Available</span>
                      {t.status.booked[0] ? (
                        <span className="line2 nowrap">Booked {dateRange(t.status.booked[0].start, t.status.booked[0].end)}</span>
                      ) : null}
                    </>
                  )}
                </td>
                <td className="actions">
                  {t.isMine ? (
                    <Link className="btn" href="/listings">
                      Your tool
                    </Link>
                  ) : (
                    <Link className={`btn${t.status.onLoan ? "" : " primary"}`} href={`/tools/${t._id}`}>
                      {t.status.onLoan ? "See dates" : "Request"}
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
