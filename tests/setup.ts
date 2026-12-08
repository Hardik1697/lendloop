/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";
import { today } from "../convex/lib/rules";

export const modules = import.meta.glob("../convex/**/*.*s");

export function addDays(n: number, from = today()): string {
  const d = new Date(`${from}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** A fresh backend with Alex (admin), Priya, Sam and Mei signed up. */
export async function setup() {
  process.env.ADMIN_EMAILS = "alex@example.com";
  process.env.APP_TIMEZONE = "Europe/London";
  delete process.env.N8N_NOTIFY_WEBHOOK_URL;
  const t = convexTest(schema, modules);
  const as = (name: string) =>
    t.withIdentity({
      tokenIdentifier: `test|${name}`,
      email: `${name}@example.com`,
      emailVerified: true,
      givenName: name[0].toUpperCase() + name.slice(1),
    });
  const alex = as("alex");
  const priya = as("priya");
  const sam = as("sam");
  const mei = as("mei");
  for (const u of [alex, priya, sam, mei]) await u.mutation(api.users.store, {});
  const drill = await priya.mutation(api.tools.create, {
    name: "Cordless drill",
    category: "Power tools",
    condition: "Good",
    description: "18 V drill with two batteries.",
  });
  return { t, alex, priya, sam, mei, drill, anon: t };
}
