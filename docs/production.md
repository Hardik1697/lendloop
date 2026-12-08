# Running LendLoop in production

What I would change before real neighbours used it.

## Hosting (AWS)

- **App:** Next.js on Vercel or AWS Amplify, or as a container on ECS Fargate behind CloudFront.
- **Convex:** managed Convex Cloud, with no backend to run. If it must stay self-hosted, run the backend on ECS Fargate with Postgres on RDS and files on S3. The backend supports both through `POSTGRES_URL` and the `S3_*` variables.
- **n8n:** on ECS Fargate in queue mode (main + workers + Redis on ElastiCache), with Postgres on RDS instead of SQLite. Put the webhook behind an ALB and keep the editor UI on a private network or behind SSO.
- **Email:** a real sender (SES, Postmark) with SPF, DKIM and DMARC set up, plus bounce handling. Mailpit is for local use only.

## Secrets

- Move every secret to AWS Secrets Manager (or SSM Parameter Store), injected at runtime. Nothing in images or env files.
- Rotate the two HMAC secrets on a schedule. To allow overlap, accept the current and the previous secret for a short window.
- Use a production Clerk instance with its own domain. Set `N8N_ENCRYPTION_KEY` explicitly and back it up.

## Security

- Rate-limit the public page and the n8n webhook (CloudFront/WAF), and cap request sizes.
- Add an audit log of admin actions (remove listing, Trusted Lender), kept apart from app data. Send AWS-level activity to CloudTrail.
- Restrict who can reach the n8n editor (SSO, IP allow-list), and turn on n8n's own user management.
- Add a privacy notice, a data-retention policy (for example, delete inbox notices after 12 months), and account deletion that removes personal data while keeping anonymous loan history.

## Reliability and monitoring

- Ship logs from the app, Convex and n8n to one place (Datadog or CloudWatch). Track errors with Sentry.
- Alert on: notices stuck in "failed", the error workflow firing, the 09:00 reminder run not finishing, and Convex function error rates.
- Back up Postgres (RDS snapshots) and the n8n database. Test a restore.
- Keep workflow JSON in git as the source of truth and deploy it from CI with the n8n CLI or API, not by hand in the editor.

## Product

- Real email for notices, with an unsubscribe link and per-event preferences.
- Photos for tools (Convex file storage, size and type checked).
- A neighbourhood boundary (invite-only or postcode-based), so the board stays local.
