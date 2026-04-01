# Prompt Coach v2.1

Secure multi-user prompt engineering platform (TH/EN) with Clerk auth, Neon Postgres, workspace RBAC, share links, provider contract checks, and research-backed library ingestion.

## Core capabilities

- Clerk authentication (Email OTP + OAuth) with session bootstrap
- Personal + team workspaces with roles: `owner | admin | editor | viewer`
- Prompt visibility and sharing:
  - `private`
  - `workspace`
  - `unlisted_link` (token, expiry, revoke)
- Provider contract layer (OpenAI, Anthropic, Google Gemini, Meta Llama)
- Research integration:
  - DAIR Prompt Engineering Guide
  - prompts.chat
  - source/license/last_verified metadata and moderation status
- Audit events + soft delete model (`deleted_at`)
- Legacy localStorage identity mapping support (`prompt-coach-user-id`, `claude-coach-user-id`)

## Tech stack

- Next.js 14 (App Router)
- TypeScript
- Clerk (`@clerk/nextjs`)
- Neon Postgres (`postgres` driver)
- Vitest (provider contract + schema regression tests)

## Environment variables

Create `.env.local`:

```bash
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_xxx
CLERK_SECRET_KEY=sk_test_xxx
NEON_DATABASE_URL=postgres://USER:PASSWORD@HOST/DB?sslmode=require

ADMIN_EMAILS=admin1@example.com,admin2@example.com
PROMPT_RESTORE_WINDOW_DAYS=30

# Optional feature flags (default true in code)
ENABLE_AUTH_REQUIRED=true
ENABLE_WORKSPACES=true
ENABLE_PROMPT_SHARING=true
ENABLE_EXTERNAL_LIBRARY=true
```

Detailed setup steps: `docs/CLERK_NEON_SETUP.md`.

## Database setup (Neon)

### Fresh install

1. Create a Neon Postgres database.
2. Run [`neon-schema.sql`](./neon-schema.sql) in Neon SQL editor.

### Existing legacy install

Use a new Neon database for v2.1 and migrate data with export/import scripts before cutover. This avoids schema drift and avoids touching the old production app.

## Local development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Quality gates

```bash
npm run lint
npm run test
npm run build
```

## Safe deployment workflow

This repository includes deploy guardrails to prevent accidentally overwriting legacy projects.

1. Link this repo to the new project only:

```bash
npx vercel link --yes --project prompt-coach-app --scope nutnuttys-projects
```

2. Verify target project:

```bash
npm run verify:deploy-target
```

3. Safe production deploy (runs lint + test + build first):

```bash
npm run deploy:safe:prod
```

4. Safe preview deploy:

```bash
npm run deploy:safe:preview
```

Default guardrail values:

- `EXPECTED_VERCEL_PROJECT=prompt-coach-app`
- `EXPECTED_VERCEL_ORG=team_GFXAvxjE1e9EfSruNynbL7RO`
- `BLOCKED_VERCEL_PROJECT=claude-coach-app`

If `.vercel/project.json` points to `claude-coach-app`, deployment is blocked.

## CI/CD gate (GitHub Actions)

Workflows included:

- `.github/workflows/ci-gate.yml`
  - Runs on every PR and push to `main`
  - Enforces `lint + test + build`
- `.github/workflows/deploy-production.yml`
  - Runs on push to `main` (and manual dispatch)
  - Re-links to Vercel project `prompt-coach-app`
  - Enforces deploy target lock (`verify:deploy-target`)
  - Re-runs quality gates before production deploy

Required secret:

- `VERCEL_TOKEN` (repo secret)

## API surface (v2.1)

- `POST /api/auth/callback`
- `GET /api/workspaces`
- `POST /api/workspaces`
- `POST /api/workspaces/{id}/members`
- `PATCH /api/workspaces/{id}/members`
- `DELETE /api/workspaces/{id}/members`
- `GET /api/prompts`
- `POST /api/prompts`
- `PATCH /api/prompts/{id}`
- `DELETE /api/prompts/{id}`
- `POST /api/prompts/{id}/share`
- `POST /api/prompts/{id}/restore`
- `GET /api/shared/{token}`
- `GET /api/library`
- `POST /api/admin/ingest/prompts-chat`
- `POST /api/admin/ingest/prompt-guide`
- `POST /api/admin/refresh/provider-rules`

## Security validation

- Static regression checks are included in `npm run test` (`lib/schema-security.test.ts`).
- Runtime checklist for staging is in `docs/security/ACCESS_CONTROL_IDOR_TEST_CHECKLIST.md`.

## Rename + compatibility

- Brand is now `Prompt Coach`.
- localStorage key migrated: `claude-coach-user-id` -> `prompt-coach-user-id`.
- Legacy records are mapped at first authenticated bootstrap via `legacy_user_mappings`.

## License

MIT
