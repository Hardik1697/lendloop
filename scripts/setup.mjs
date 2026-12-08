#!/usr/bin/env node
// One-time local setup: `npm run setup`. Safe to run again.
// Starts Docker services, gets Clerk dev keys, configures Convex and seeds demo data.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const ENV = ".env.local";
const sh = (cmd, opts = {}) => (execSync(cmd, { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", ...opts }) ?? "").trim();
const step = (msg) => console.log(`\n▸ ${msg}`);

function readEnv() {
  if (!existsSync(ENV)) return {};
  return Object.fromEntries(
    readFileSync(ENV, "utf8")
      .split("\n")
      .filter((l) => /^[A-Z0-9_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}
function writeEnv(values) {
  const env = { ...readEnv(), ...values };
  writeFileSync(ENV, Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
}
const secret = () => randomBytes(32).toString("hex");
const issuerFrom = (pk) => `https://${Buffer.from(pk.split("_")[2], "base64").toString().replace(/\$$/, "")}`;

async function waitFor(url, label) {
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`${label} did not start. Check: docker compose logs`);
}

async function clerk(path, init = {}) {
  const res = await fetch(`https://api.clerk.com/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${readEnv().CLERK_SECRET_KEY}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`Clerk ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

step("Shared secrets for LendLoop ⇄ n8n signatures");
{
  const env = readEnv();
  writeEnv({ APP_TO_N8N_SECRET: env.APP_TO_N8N_SECRET || secret(), N8N_TO_APP_SECRET: env.N8N_TO_APP_SECRET || secret() });
  // Docker Compose reads .env: give it only the two n8n secrets, nothing else.
  const e = readEnv();
  writeFileSync(".env", `APP_TO_N8N_SECRET=${e.APP_TO_N8N_SECRET}\nN8N_TO_APP_SECRET=${e.N8N_TO_APP_SECRET}\n`);
}

step("Starting Convex, n8n and Mailpit in Docker");
sh("docker compose up -d", { stdio: "inherit" });
await waitFor("http://127.0.0.1:3210/version", "Convex");

step("Clerk keys");
if (!readEnv().CLERK_SECRET_KEY) {
  console.log("No Clerk keys found: creating temporary dev keys (no Clerk account needed).");
  sh("npx -y clerk@latest init --framework next --accountless --pm npm --no-skills -y", { stdio: "inherit" });
}
const { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: pk } = readEnv();
if (!pk) throw new Error("Clerk keys are missing from .env.local");
const issuer = issuerFrom(pk);
console.log(`Using Clerk instance ${issuer}`);

step("Clerk: token template for Convex and demo users");
const templates = await clerk("/jwt_templates");
const claims = { aud: "convex", email: "{{user.primary_email_address}}", email_verified: "{{user.email_verified}}", given_name: "{{user.first_name}}", family_name: "{{user.last_name}}" };
const template = templates.find((t) => t.name === "convex");
const templateBody = JSON.stringify({ name: "convex", claims, lifetime: 3600 });
if (template) await clerk(`/jwt_templates/${template.id}`, { method: "PATCH", body: templateBody });
else await clerk("/jwt_templates", { method: "POST", body: templateBody });
const DEMO = [
  ["maya", "Maya", "Brooks"],
  ["nora", "Nora", "Patel"],
  ["ben", "Ben", "Carter"],
  ["lucia", "Lucia", "Gomez"],
  ["owen", "Owen", "Reid"],
];
const people = [];
for (const [key, firstName, lastName] of DEMO) {
  const email = `${key}+clerk_test@example.com`;
  const found = await clerk(`/users?email_address=${encodeURIComponent(email)}`);
  const names = { first_name: firstName, last_name: lastName };
  const user = found[0]
    ? await clerk(`/users/${found[0].id}`, { method: "PATCH", body: JSON.stringify(names) })
    : await clerk("/users", { method: "POST", body: JSON.stringify({ email_address: [email], ...names, skip_password_requirement: true }) });
  people.push({ key, firstName, lastName, email, tokenIdentifier: `${issuer}|${user.id}` });
}

step("Convex: admin key, settings and functions");
const adminKey = sh("docker compose exec -T convex ./generate_admin_key.sh").split("\n").pop();
writeEnv({
  CONVEX_SELF_HOSTED_URL: "http://127.0.0.1:3210",
  CONVEX_SELF_HOSTED_ADMIN_KEY: adminKey,
  NEXT_PUBLIC_CONVEX_URL: "http://127.0.0.1:3210",
});
const e = readEnv();
const convexEnv = {
  CLERK_JWT_ISSUER_DOMAIN: issuer,
  ADMIN_EMAILS: e.ADMIN_EMAILS || "maya+clerk_test@example.com",
  APP_TIMEZONE: e.APP_TIMEZONE || "Europe/London",
  APP_TO_N8N_SECRET: e.APP_TO_N8N_SECRET,
  N8N_TO_APP_SECRET: e.N8N_TO_APP_SECRET,
  N8N_NOTIFY_WEBHOOK_URL: "http://n8n:5678/webhook/lendloop-notify",
};
for (const [k, v] of Object.entries(convexEnv)) sh(`npx convex env set ${k} ${JSON.stringify(v)}`);
sh("npx convex dev --once", { stdio: "inherit" });

step("n8n: SMTP credential (Mailpit) and the three workflows");
await waitFor("http://127.0.0.1:5678/healthz/readiness", "n8n");
const cred = [{ id: "LLsmtpMailpit001", name: "LendLoop SMTP (Mailpit)", type: "smtp", data: { user: "", password: "", host: "mailpit", port: 1025, secure: false, disableStartTls: true } }];
writeFileSync(".n8n-cred.tmp.json", JSON.stringify(cred));
try {
  sh("docker compose cp .n8n-cred.tmp.json n8n:/tmp/cred.json");
  sh("docker compose exec -T n8n n8n import:credentials --input=/tmp/cred.json");
  sh("docker compose exec -T -u root n8n rm -f /tmp/cred.json");
} finally {
  rmSync(".n8n-cred.tmp.json", { force: true });
}
sh("docker compose exec -T n8n n8n import:workflow --separate --input=/lendloop/workflows");
// The error handler must be published too, or n8n 3 never runs it.
for (const id of ["LLrequestNotify1", "LLoverdueRemind1", "LLerrorHandler01"]) sh(`docker compose exec -T n8n n8n publish:workflow --id=${id}`);
sh("docker compose restart n8n");
await waitFor("http://127.0.0.1:5678/healthz/readiness", "n8n");

step("Demo data");
console.log(sh(`npx convex run seed:run ${JSON.stringify(JSON.stringify({ people }))}`));

console.log(`
✓ Setup done. Start the app with:  npm run dev   then open http://localhost:3000

Demo logins (email code is always 424242):
  ${people.map((p) => `${p.email}${p.key === "maya" ? "  (admin)" : ""}`).join("\n  ")}

Mailpit (all emails land here): http://localhost:8025
n8n: http://localhost:5678   (create the owner account on first visit)
Send overdue reminders now instead of 09:00:  npm run reminders
Convex dashboard: http://localhost:6791  (admin key is in .env.local)
`);
