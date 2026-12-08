"use client";

import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { RequestTable } from "@/components/RequestTable";

export default function IncomingPage() {
  const rows = useQuery(api.requests.incoming);
  return (
    <>
      <h1>Lending</h1>
      <p className="sub">Requests to borrow your tools</p>
      <RequestTable rows={rows} side="lender" />
    </>
  );
}
