#!/usr/bin/env node
// `npm run check:secrets`: fail if a file that would be committed holds a secret.
// Scans every tracked or new (not ignored) file, and the n8n workflow JSON in detail.
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const PATTERNS = [
  ["Clerk secret key", /\bsk_(?:test|live)_[A-Za-z0-9]{20,}/],
  ["Convex admin or deploy key", /\b(?:convex-self-hosted|prod|dev|preview):?[a-z0-9-]*\|[0-9a-f]{40,}/],
  ["Private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Slack webhook", /hooks\.slack\.com\/services\/T[A-Z0-9]{6,}\/B[A-Z0-9]{6,}\/[A-Za-z0-9]{16,}/],
  ["Discord webhook", /discord(?:app)?\.com\/api\/webhooks\/\d{6,}\/[\w-]{30,}/],
  ["Hard-coded secret", /\b(?:secret|password|api[_-]?key|token)\b["']?\s*[:=]\s*["'][A-Za-z0-9+/_-]{24,}["']/i],
];
const SKIP = [/^package-lock\.json$/, /\.(ico|png|jpe?g|gif|webp|woff2?)$/, /^\.env\.example$/];

const files = execSync("git ls-files -co --exclude-standard", { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && existsSync(f) && !SKIP.some((re) => re.test(f)));

// Real local values (from git-ignored env files) must never appear in a committed file.
const localValues = [".env.local", ".env"]
  .filter(existsSync)
  .flatMap((f) => readFileSync(f, "utf8").split("\n"))
  .map((l) => l.slice(l.indexOf("=") + 1).trim())
  .filter((v) => v.length >= 16 && !/^https?:\/\//.test(v));

const problems = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const [name, re] of PATTERNS) if (re.test(text)) problems.push(`${file}: looks like a ${name}`);
  if (localValues.some((v) => text.includes(v))) problems.push(`${file}: contains a value from your local env files`);
}

// n8n workflows: no embedded credential data, and secret-like fields only as expressions.
for (const file of files.filter((f) => f.startsWith("n8n/workflows/") && f.endsWith(".json"))) {
  const wf = JSON.parse(readFileSync(file, "utf8"));
  for (const node of wf.nodes ?? []) {
    for (const cred of Object.values(node.credentials ?? {})) {
      if (Object.keys(cred).some((k) => !["id", "name"].includes(k))) problems.push(`${file}: node "${node.name}" embeds credential data`);
    }
    const walk = (value, key = "") => {
      if (typeof value === "string") {
        if (/secret|password|token|apikey|api_key/i.test(key) && value && !value.startsWith("=")) {
          problems.push(`${file}: node "${node.name}" has a literal value in "${key}"`);
        }
      } else if (value && typeof value === "object") {
        for (const [k, v] of Object.entries(value)) walk(v, k);
      }
    };
    walk(node.parameters);
  }
}

if (problems.length) {
  console.error(`✖ Possible secrets found:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`✓ No secrets found in ${files.length} files (including ${files.filter((f) => f.startsWith("n8n/")).length} n8n workflow files).`);
