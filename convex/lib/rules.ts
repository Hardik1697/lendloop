import { ConvexError } from "convex/values";

export const CATEGORIES = [
  "Power tools",
  "Hand tools",
  "Garden",
  "Kitchen",
  "Camping",
  "Cleaning",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CONDITIONS = ["New", "Good", "Fair", "Worn"] as const;

export const REQUEST_STATUSES = ["pending", "approved", "declined", "cancelled", "returned"] as const;

export const MAX_LOAN_DAYS = 30;
export const LIMITS = { name: 60, description: 280, reason: 200 };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date (YYYY-MM-DD) in the one app-wide timezone (rule 15). */
export function today(now = Date.now()): string {
  const tz = process.env.APP_TIMEZONE || "Europe/London";
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(now));
}

/** How neighbours see each other: first name and last initial, e.g. "Nora P." */
export function shortName(u: { firstName: string; lastName?: string } | null | undefined): string {
  if (!u) return "";
  return u.lastName ? `${u.firstName} ${u.lastName[0]}.` : u.firstName;
}

/** How admins see people: full name, e.g. "Nora Patel". */
export function fullName(u: { firstName: string; lastName?: string } | null | undefined): string {
  return u ? [u.firstName, u.lastName].filter(Boolean).join(" ") : "";
}

export function isDay(s: string): boolean {
  return DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

/** Inclusive day count between two YYYY-MM-DD dates. */
export function dayCount(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
}

export function overlaps(a: { startDate: string; endDate: string }, b: { startDate: string; endDate: string }) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

export type LoanState = "pending" | "approved" | "on_loan" | "overdue" | "declined" | "cancelled" | "returned";

/** What a request means today (rule 11): approved turns into on loan, then overdue. */
export function loanState(r: { status: string; startDate: string; endDate: string }, day = today()): LoanState {
  if (r.status !== "approved") return r.status as LoanState;
  if (day > r.endDate) return "overdue";
  if (day >= r.startDate) return "on_loan";
  return "approved";
}

export function cleanText(s: string, max: number, field: string): string {
  const t = s.trim();
  if (!t) throw new ConvexError(`${field} is required`);
  if (t.length > max) throw new ConvexError(`${field} must be ${max} characters or fewer`);
  return t;
}
