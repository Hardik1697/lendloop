"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@convex/_generated/api";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const store = useMutation(api.users.store);
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const counts = useQuery(api.requests.counts, me ? {} : "skip");
  const [storeError, setStoreError] = useState<string | null>(null);
  const path = usePathname();
  // The phone menu stays open only on the page it was opened on.
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === path;

  useEffect(() => {
    if (isAuthenticated) store().catch(() => setStoreError("We couldn't load your account. Please sign in again."));
  }, [isAuthenticated, store]);

  const items: [string, string, number?][] = [
    ["/browse", "Browse"],
    ["/listings", "My tools"],
    ["/requests", "Borrowing"],
    ["/incoming", "Lending", counts?.incoming],
    ["/inbox", "Inbox", counts?.unread],
  ];
  if (me?.isAdmin) items.push(["/admin", "Admin"]);
  const waiting = (counts?.incoming ?? 0) + (counts?.unread ?? 0);
  const current = (href: string) => (path === href || path.startsWith(`${href}/`) ? "page" : undefined);

  return (
    <div className="shell">
      <nav className={menuOpen ? "side open" : "side"} aria-label="Main">
        <Link className="logo" href="/browse">
          LendLoop
        </Link>
        <button
          className="menu-btn"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="main-menu"
          onClick={() => setMenuPath(menuOpen ? null : path)}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d={menuOpen ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} />
          </svg>
          {waiting && !menuOpen ? <span className="count">{waiting}</span> : null}
        </button>
        <div className="menu" id="main-menu">
          {items.map(([href, label, count]) => (
            <Link key={href} className="item" href={href} aria-current={current(href)}>
              {label}
              {count ? <span className="count">{count}</span> : null}
            </Link>
          ))}
          <span className="grow" />
          <Link className="item" href="/notices" aria-current={current("/notices")}>
            Settings
          </Link>
          <span className="who">
            {me?.firstName}
            <SignOutButton>
              <button className="btn" style={{ minHeight: 36, padding: "4px 12px" }}>
                Sign out
              </button>
            </SignOutButton>
          </span>
        </div>
      </nav>
      <main className="content">
        {storeError ? <p className="error">{storeError}</p> : isLoading || !me ? <p className="muted">Loading…</p> : children}
      </main>
    </div>
  );
}
