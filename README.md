# LendLoop

A neighbourhood tool-lending board. Neighbours list tools, ask to borrow them for a date range, and get notices and overdue reminders sent by n8n.

**Stack:** Next.js 16 (App Router) · Clerk · Convex (self-hosted in Docker) · n8n (self-hosted in Docker) · TypeScript.

## Brief checklist

Every requirement from the brief, and where it lives.

| Brief asks | Where |
|---|---|
| **Public page** | |
| Name and tagline | `src/app/page.tsx` |
| Read-only list of available tools, name + category only, from Convex | `tools.listPublic` in `convex/tools.ts` returns only `name`, `category` and a key. Tools out on loan are hidden. |
| "Sign in to lend or borrow" wired to Clerk | `src/app/page.tsx` (Clerk `SignInButton`) |
| **Signed in** | |
| List a tool (name, category, condition, description) | `/listings/new`, `tools.create` |
| Request to borrow for a date range | `/tools/[id]` calendar, `requests.create` |
| Approve / decline requests on own tools | `/incoming`, `requests.approve` / `requests.decline` |
| Mark a loan returned | `/incoming`, `requests.markReturned` |
| All tools with availability, filter by category | `/browse`, `tools.browse` |
| My tools, Borrowing, Lending | `/listings`, `/requests`, `/incoming` |
| **Roles** | |
| Admin: remove any listing, view all loans, mark Trusted Lender | `/admin`, `/admin/listings`, `/admin/people`; `convex/admin.ts` |
| User: only own listings and own requests | `convex/lib/auth.ts` helpers, used by every function |
| Enforced in Convex, not only the UI | Every query and mutation checks access on the server. `tests/access.test.ts` proves it. |
| **n8n** | |
| Request notification via webhook, minimal fields | `n8n/workflows/1-request-notification.json`, `convex/outbox.ts` |
| Daily overdue reminders from a Convex HTTP endpoint, status written back | `n8n/workflows/2-overdue-reminders.json`, `convex/http.ts` |
| HMAC-signed payloads, verified on both sides | `convex/lib/hmac.ts` and the "Verify signature" / "Sign …" Code nodes |
| Secrets in env vars and n8n credentials only | `.env*` files are git-ignored. Workflows read `$env.LENDLOOP_*`; SMTP is an n8n credential. |
| Idempotent write-backs | `convex/n8n.ts` (keys: outbox id, loan + day, run id). Tested in `tests/n8n.test.ts`. |
| Retries and an error workflow; no silent failures | Node retries in n8n, the Convex outbox retries with backoff, and `n8n/workflows/3-error-handler.json` reports failures. Admin › All loans shows each failed notice with its reason and a **Retry** button. |
| Bonus: automation activity on each loan | "Reminder sent 2 h ago" / "Notice waiting, retrying" lines in Borrowing, Lending and Admin, plus a **History** timeline per loan |
| **Deliverables** | |
| Repo, exported workflow JSON, README, production note | This repo, `n8n/workflows/`, this file, [`docs/production.md`](docs/production.md) |

## Run it locally

You need **Docker** (with Compose) and **Node.js 20.9+**. No Clerk account is needed.

```bash
npm install
```

```bash
npm run setup
```

```bash
npm run dev
```

Then open **http://localhost:3000** (use `localhost`, not `127.0.0.1`).

`npm run setup` is safe to run again. It:

1. creates the two signing secrets for LendLoop ⇄ n8n,
2. starts Convex, the Convex dashboard, n8n and Mailpit in Docker,
3. gets temporary Clerk dev keys with `clerk init --accountless` if you don't have keys yet,
4. creates Clerk's `convex` token template and five demo users,
5. configures Convex (auth, admin list, secrets) and deploys the functions,
6. imports the SMTP credential and the three workflows into n8n, and switches them on,
7. seeds demo data, including an overdue loan.

### Demo logins

Sign in with any of these emails. The email code is always **424242** (Clerk test emails).

| Email | Who |
|---|---|
| `maya+clerk_test@example.com` | Maya Brooks, admin |
| `ben+clerk_test@example.com` | Ben Carter: borrows a lot, has an overdue tent |
| `nora+clerk_test@example.com` | Nora Patel: trusted lender |
| `lucia+clerk_test@example.com`, `owen+clerk_test@example.com` | Lucia Gomez and Owen Reid, neighbours |

Neighbours see each other as "Nora P." The app shows these emails without the `+clerk_test` part.

### Things to try

- As **Ben**, request a tool. Then sign in as its lender and approve it. The notice email lands in **Mailpit** (http://localhost:8025) and in the borrower's in-app Inbox.
- Run the overdue reminders now instead of waiting for 09:00: `npm run reminders`. Ben gets an email and an Inbox notice, and the loan shows "Reminder sent". Run it again: no second reminder that day.
- Stop Mailpit (`docker compose stop mailpit`) and make a request. n8n retries, then reports the failure. As **Maya**, Admin › All loans › "Notice failed" shows it with the reason. Start Mailpit again and press **Retry**.
- Open **History** under any request to see each step, its notice and any reminders.
- In **Settings**, paste a Discord or Slack webhook link to get notices in a channel too. Only links on Discord's or Slack's webhook hosts are accepted.

### Local services

| Service | URL |
|---|---|
| App | http://localhost:3000 |
| Mailpit (every email lands here) | http://localhost:8025 |
| n8n (create the owner account on first visit) | http://localhost:5678 |
| Convex dashboard (admin key is in `.env.local`) | http://localhost:6791 |

### Tests

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run lint
```

34 tests run the Convex functions in memory (`convex-test`): access rules, loan rules, the notice queue, HMAC checks, the n8n endpoints, the chat-link checks, admin retry and loan history.

```bash
npm run check:secrets
```

Scans every file that would be committed, and each n8n workflow in detail, for keys and passwords, including any real value from your local env files. `npm run check` runs type-check, lint, tests and this scan together.

## Environment variables

`npm run setup` writes all of these. None are committed; `.env*` is git-ignored. See [`.env.example`](.env.example).

| Variable | Where it's used | What it is |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Next.js, setup | Clerk keys (dev keys from `clerk init`, or your own app's) |
| `NEXT_PUBLIC_CONVEX_URL` | Browser | Convex API, `http://127.0.0.1:3210` |
| `CONVEX_SELF_HOSTED_URL`, `CONVEX_SELF_HOSTED_ADMIN_KEY` | Convex CLI | Deploy to the self-hosted backend. The key is generated inside the container. |
| `APP_TO_N8N_SECRET` | Convex, n8n | Signs Convex → n8n webhooks |
| `N8N_TO_APP_SECRET` | n8n, Convex | Signs n8n → Convex calls |
| `ADMIN_EMAILS` (optional) | Convex | Comma-separated admin emails. Default: Maya's demo email. |
| `APP_TIMEZONE` (optional) | Convex | One timezone for "today" and "overdue". Default `Europe/London`. |

Convex also holds `CLERK_JWT_ISSUER_DOMAIN` and `N8N_NOTIFY_WEBHOOK_URL` (set by setup with `npx convex env set`). Docker Compose reads only the two signing secrets, from `.env`. n8n sees them as `LENDLOOP_APP_TO_N8N_SECRET` and `LENDLOOP_N8N_TO_APP_SECRET`.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>Next.js app] -- Clerk sign-in --> C[Clerk]
  B -- queries / mutations<br/>with Clerk JWT --> X[(Convex<br/>self-hosted)]
  X -- signed webhook<br/>from the outbox --> N[n8n]
  N -- SMTP --> M[Mailpit]
  N -- signed write-backs<br/>/n8n/* HTTP endpoints --> X
  N -. daily 09:00 .-> N
```

- **Next.js** renders the pages. All data comes live from Convex in the browser. `src/proxy.ts` (Next 16's renamed middleware) sends signed-out visitors to sign-in, but that is only for comfort: Convex checks everything again.
- **Clerk** signs users in. A Clerk JWT template named `convex` (audience `convex`, verified email, first name) is what Convex trusts (`convex/auth.config.ts`).
- **Convex** holds the data and every rule.
  - `convex/tools.ts`, `requests.ts`, `admin.ts`, `users.ts`, `notices.ts`: the app's functions.
  - `convex/lib/auth.ts`: `requireUser`, `requireAdmin`, `requireToolOwner`, `requireRequestRole`.
  - `convex/lib/rules.ts`: categories, dates, "today" in one timezone, loan states.
  - `convex/outbox.ts` + `crons.ts`: the notice queue.
  - `convex/http.ts` + `n8n.ts`: the signed endpoints n8n calls.
- **n8n** sends the emails and runs the daily schedule.

### A notice, end to end

1. A mutation (say, approve) changes the request and writes a row to the **outbox** in the same transaction. Nothing is lost if n8n is down.
2. `outbox.deliver` posts it to the n8n webhook, signed. If n8n doesn't answer 2xx, it waits 30 s, 1 min, 2 min, 4 min, then marks it **failed**. A cron retries every minute. The app shows "Notice waiting, retrying" or "Notice failed".
3. n8n checks the signature (401 if wrong), answers 202, emails the recipient if they want email, then calls `/n8n/notice-delivered`, signed. Convex writes the Inbox notice once per outbox id.
4. If the email still fails after n8n's retries, the workflow reports it to `/n8n/automation-runs`, and the notice shows as failed in Admin. Anything else that breaks a run goes to the error workflow, which reports the same way.

### Overdue reminders

At 09:00 (Europe/London), n8n calls `GET /n8n/overdue`, signed. Convex returns loans past their end date and not returned, minus any already reminded today. n8n emails each borrower and posts the result to `/n8n/reminders`. Convex keeps one record per loan per day, so a retried run never reminds twice. A failed day can later turn into sent.

## Security and data-minimisation decisions

- **Access rules live in Convex.** Each function starts with one of four helpers. The UI hides buttons too, but the server is the one that says no. Tests cover signed-out access, cross-user edits, request roles and admin-only actions.
- **Admins come from a server setting** (`ADMIN_EMAILS`), checked against the **verified** email in the Clerk token. There is no "make admin" button and no first-user-wins.
- **Signatures both ways:** HMAC-SHA256 over `timestamp.METHOD path.body`, two separate secrets, a 5-minute window and a constant-time compare. An old, replayed or re-pointed request fails.
- **Idempotent write-backs:** every write from n8n has a natural key (outbox id, loan + day, execution id). A retry finds the key and does nothing.
- **Secrets:** only in git-ignored env files, Convex env, n8n env and n8n credentials. The workflow JSON holds none: it reads `$env.LENDLOOP_*`, and the SMTP login is an n8n credential imported at setup. Docker Compose gets only the two signing secrets, not the Clerk or Convex keys.
- **Data minimisation:**
  - The public page returns only tool name and category.
  - Before approval, each side sees only the other's first name. After approval, the borrower and lender see each other's email, and nobody else ever does.
  - The Trusted Lender badge is shown to signed-in users only.
  - n8n receives only the recipient's first name, their email (only if they opted in), the event and the message text. No user ids or other people's addresses.
  - The overdue endpoint returns the same few fields.
- **Chat links can't be pointed inward:** a Discord/Slack webhook link must be `https`, on Discord's or Slack's own webhook host and path, with no port, login or query. Convex checks on save, and n8n checks again before posting, so no one can make LendLoop call an internal address. The link is treated as a secret: the browser only ever sees its last four characters.
- **Nothing is hard-deleted.** Deleted or removed tools are hidden but kept, so loan history stays intact.
- **Validation on the server:** fixed category and condition lists, length limits, dates checked (today or later, at most 30 days, no overlap with approved loans).

## Beyond the brief

- An **outbox** with backoff, so notices survive n8n being down and failures stay visible.
- **Replay-proof** signatures (timestamp and path in the HMAC).
- **Tests** for the access rules, the loan rules and the n8n endpoints.
- **One-command setup** with no Clerk account, demo logins and seeded data, including an overdue loan.
- An in-app **Inbox** and per-user **email opt-out**.
- **Discord or Slack** notices per user, with the link checked on both sides.
- **Retry** for failed notices, and a **History** timeline on each loan.
- A **secret check** (`npm run check:secrets`) for the repo and the workflow JSON.
- Loan rules beyond the brief: no borrowing your own tool, 30-day limit, overlap handling, a cancel window, and no deleting a tool that's on loan.

## Known limits

- On a phone, wide tables scroll sideways inside their box.
- No live demo link yet. It needs hosted Convex, n8n and Clerk accounts.
- The Clerk dev keys from `clerk init --accountless` are temporary. Run `clerk auth login` to claim the app if you want to keep it.

## Production

See [`docs/production.md`](docs/production.md).
