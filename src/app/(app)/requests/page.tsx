"use client";

import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { RequestTable } from "@/components/RequestTable";

export default function MyRequestsPage() {
  const rows = useQuery(api.requests.mine);
  return (
    <>
      <h1>Borrowing</h1>
      <p className="sub">Tools you asked to borrow</p>
      <RequestTable rows={rows} side="borrower" />
    </>
  );
}
