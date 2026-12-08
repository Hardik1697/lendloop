import { ConvexError } from "convex/values";

const day = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export const dateRange = (start: string, end: string) => (start === end ? day(start) : `${day(start)} – ${day(end)}`);
export const shortDay = day;

export function ago(ms: number, now = Date.now()): string {
  const mins = Math.round((now - ms) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export const STATE_LABEL: Record<string, [string, string]> = {
  pending: ["Waiting", "warn"],
  approved: ["Approved", "ok"],
  on_loan: ["On loan", ""],
  overdue: ["Overdue", "bad"],
  returned: ["Returned", ""],
  declined: ["Declined", ""],
  cancelled: ["Cancelled", ""],
};

export function errorText(e: unknown): string {
  if (e instanceof ConvexError) return String(e.data);
  return "Something went wrong. Please try again.";
}

type Automation = {
  reminder: { at: number; status: string; count: number } | null;
  notice: { at: number; status: string; tries: number } | null;
};

/** One short line about what n8n last did for this request (bonus R21). */
export function automationText(a: Automation): string | null {
  if (a.reminder) {
    const n = a.reminder.count > 1 ? ` (${a.reminder.count} so far)` : "";
    return a.reminder.status === "sent" ? `Reminder sent ${ago(a.reminder.at)}${n}` : `Reminder failed ${ago(a.reminder.at)}`;
  }
  if (!a.notice) return null;
  if (a.notice.status === "sent") return `Notice sent ${ago(a.notice.at)}`;
  if (a.notice.status === "failed") return "Notice failed after several tries";
  return a.notice.tries ? `Notice waiting, retrying (try ${a.notice.tries + 1})` : "Notice waiting to send";
}

// Demo logins use Clerk test addresses ("nora+clerk_test@…"); show them plainly.
export const shownEmail = (email: string) => email.replace("+clerk_test@", "@");
