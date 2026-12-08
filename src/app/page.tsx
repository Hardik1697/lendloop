"use client";

import Link from "next/link";
import { SignInButton } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";

export default function PublicPage() {
  const tools = useQuery(api.tools.listPublic);
  const { isAuthenticated } = useConvexAuth();

  const cta = isAuthenticated ? (
    <Link className="btn primary big" href="/browse">
      Go to LendLoop
    </Link>
  ) : (
    <SignInButton>
      <button className="btn primary big">Sign in to lend or borrow</button>
    </SignInButton>
  );

  return (
    <>
      <header className="public-top">
        <span className="logo">LendLoop</span>
        {isAuthenticated ? null : (
          <SignInButton>
            <button className="btn">Sign in</button>
          </SignInButton>
        )}
      </header>
      <main>
        <section className="hero">
          <h1>
            Borrow what you&nbsp;need.
            <br />
            Lend what you&nbsp;don&apos;t.
          </h1>
          <p>A tool-lending board for your neighbourhood.</p>
          {cta}
        </section>
        <section className="public-list" aria-labelledby="available">
          <h2 id="available">Available now{tools ? ` · ${tools.length} tools` : ""}</h2>
          <div className="panel">
            <table>
              <thead>
                <tr>
                  <th>Tool</th>
                  <th>Category</th>
                </tr>
              </thead>
              <tbody>
                {tools === undefined ? (
                  <tr>
                    <td colSpan={2} className="empty">
                      Loading…
                    </td>
                  </tr>
                ) : tools.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="empty">
                      Nothing to borrow right now. Sign in to list the first tool.
                    </td>
                  </tr>
                ) : (
                  tools.map((t) => (
                    <tr key={t.key}>
                      <td>{t.name}</td>
                      <td>{t.category}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}
