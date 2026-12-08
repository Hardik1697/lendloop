import { STATE_LABEL } from "@/lib/format";

export function Status({ state, children }: { state: string; children?: React.ReactNode }) {
  const [label, tone] = STATE_LABEL[state] ?? [state, ""];
  return <span className={`st ${tone}`}>{children ?? label}</span>;
}

export function Trusted({ label = "Trusted" }: { label?: string }) {
  return (
    <span className="trusted">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {label}
    </span>
  );
}
