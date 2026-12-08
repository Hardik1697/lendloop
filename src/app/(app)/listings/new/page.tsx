import Link from "next/link";
import { ToolForm } from "@/components/ToolForm";

export default function NewToolPage() {
  return (
    <>
      <Link href="/listings" className="muted">
        ‹ My tools
      </Link>
      <h1 style={{ marginTop: 16 }}>List a tool</h1>
      <p className="sub">Neighbours see the name, category, condition and description.</p>
      <ToolForm />
    </>
  );
}
