"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";

const TABS = [
  ["/admin", "All loans"],
  ["/admin/listings", "Listings"],
  ["/admin/people", "People"],
];

/** Admin tabs. The server checks admin rights on every call; this only hides the page. */
export function AdminFrame({ sub, children }: { sub?: string; children: React.ReactNode }) {
  const me = useQuery(api.users.me);
  const path = usePathname();
  if (!me) return null;
  if (!me.isAdmin)
    return (
      <>
        <h1>Admins only</h1>
        <p className="sub">This page is for LendLoop admins.</p>
      </>
    );
  return (
    <>
      <h1>Admin</h1>
      <p className="sub">{sub ?? " "}</p>
      <nav className="tabs" aria-label="Admin">
        {TABS.map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </>
  );
}

export function useIsAdmin() {
  return useQuery(api.users.me)?.isAdmin === true;
}
