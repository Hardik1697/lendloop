"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ToolForm } from "@/components/ToolForm";

export default function EditToolPage() {
  const { id } = useParams<{ id: string }>();
  const tools = useQuery(api.tools.mine);
  const tool = tools?.find((t) => t._id === id);
  return (
    <>
      <Link href="/listings" className="muted">
        ‹ My tools
      </Link>
      <h1 style={{ marginTop: 16 }}>Edit tool</h1>
      <p className="sub">Changes show to neighbours straight away.</p>
      {tools === undefined ? (
        <p className="muted">Loading…</p>
      ) : !tool ? (
        <p>This tool isn&apos;t one of yours, or it was removed.</p>
      ) : (
        <ToolForm
          toolId={id as Id<"tools">}
          initial={{ name: tool.name, category: tool.category, condition: tool.condition, description: tool.description }}
        />
      )}
    </>
  );
}
