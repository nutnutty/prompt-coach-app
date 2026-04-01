# Prompt Coach v2.1

Secure multi-user prompt engineering platform (TH/EN) with workspace RBAC, share links, provider contract checks, and research-backed prompt library ingestion.

## Core capabilities

- Supabase Auth required (email OTP + OAuth) with session bootstrap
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
- Strict RLS baseline (no permissive `USING (true)` policies)
- Audit events + soft delete model (`deleted_at`)

## Tech stack

- Next.js 14 (App Router)
- TypeScript
- Supabase (Auth + Postgres + RLS)
- Vitest (provider contract tests)

## Environment variables

Create `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
ADMIN_EMAILS=admin1@example.com,admin2@example.com
PROMPT_RESTORE_WINDOW_DAYS=30

# Optional feature flags (default true in code)
ENABLE_AUTH_REQUIRED=true
ENABLE_WORKSPACES=true
ENABLE_PROMPT_SHARING=true
ENABLE_EXTERNAL_LIBRARY=true
```

## Database setup

### Fresh install

1. Open Supabase SQL editor.
2. Run `supabase-schema.sql`.

### Existing install upgrade

1. Run `docs/migrations/2026-04-01-v2_1-auth-rbac-sharing.sql`.
2. Keep legacy columns during transition (`user_id TEXT`) for dual-read/backfill.
3. After 1-2 releases, remove legacy columns when data migration is complete.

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
- `POST /api/prompts/{id}/share`
- `POST /api/prompts/{id}/restore`
- `GET /api/shared/{token}`
- `POST /api/admin/ingest/prompts-chat`
- `POST /api/admin/ingest/prompt-guide`
- `POST /api/admin/refresh/provider-rules`

## Official provider sources

See `docs/OFFICIAL_PROVIDER_SOURCE_MAP.md` for the verified official source set used by `provider_rules`.

## Security validation

- Static regression checks are included in `npm run test` (`lib/schema-security.test.ts`).
- Runtime checklist for staging is in `docs/security/RLS_IDOR_TEST_CHECKLIST.md`.

## Rename + compatibility

- Brand is now `Prompt Coach`.
- localStorage key migrated: `claude-coach-user-id` -> `prompt-coach-user-id`.
- Legacy records are mapped at first authenticated bootstrap via `legacy_user_mappings`.

## License

MIT
