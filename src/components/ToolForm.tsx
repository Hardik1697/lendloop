"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CATEGORIES, CONDITIONS, LIMITS, type Category } from "@convex/lib/rules";
import { errorText } from "@/lib/format";

type Values = { name: string; category: Category; condition: (typeof CONDITIONS)[number]; description: string };

export function ToolForm({ toolId, initial }: { toolId?: Id<"tools">; initial?: Values }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const router = useRouter();
  const [v, setV] = useState<Values>(initial ?? { name: "", category: "Power tools", condition: "Good", description: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (toolId) await update({ toolId, ...v });
      else await create(v);
      router.push("/listings");
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ maxWidth: 640 }}>
      {error ? <p className="error">{error}</p> : null}
      <div className="field">
        <label htmlFor="name">Name</label>
        <input
          id="name"
          className="input"
          required
          maxLength={LIMITS.name}
          value={v.name}
          onChange={(e) => setV({ ...v, name: e.target.value })}
          placeholder="Cordless drill"
        />
      </div>
      <div className="field">
        <label htmlFor="category">Category</label>
        <select id="category" className="input" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value as Category })}>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: "0 0 20px" }}>
        <legend className="label" style={{ marginBottom: 6, padding: 0 }}>
          Condition
        </legend>
        <div className="choices">
          {CONDITIONS.map((c) => (
            <label key={c} className="choice">
              <input type="radio" name="condition" checked={v.condition === c} onChange={() => setV({ ...v, condition: c })} />
              {c}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="description">Short description</label>
        <textarea
          id="description"
          className="input"
          required
          maxLength={LIMITS.description}
          value={v.description}
          onChange={(e) => setV({ ...v, description: e.target.value })}
          placeholder="What's included, anything to know before borrowing."
        />
        <span className="muted small" style={{ textAlign: "right" }}>
          {v.description.length} / {LIMITS.description}
        </span>
      </div>
      <div className="row">
        <button className="btn primary big" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <Link className="btn big" href="/listings">
          Cancel
        </Link>
      </div>
    </form>
  );
}
