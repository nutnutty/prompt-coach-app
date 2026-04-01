# Clerk + Neon Setup Guide

This guide covers the minimum setup needed before deployment.

## 1) Create Clerk application

1. Go to Clerk Dashboard and create a new application.
2. Enable sign-in methods you want (at minimum Email OTP).
3. Optional: enable Google/GitHub OAuth.
4. Copy keys:
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`

## 2) Create Neon database

1. Create a new Neon project/database.
2. Copy connection string to `NEON_DATABASE_URL`.
3. Run [`neon-schema.sql`](../neon-schema.sql) once.

## 3) Local environment

Copy `.env.example` to `.env.local` and fill values:

```bash
cp .env.example .env.local
```

Required:
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `NEON_DATABASE_URL`

Optional:
- `ADMIN_EMAILS` (comma-separated emails for admin endpoints)
- feature flags (`ENABLE_*`)

## 4) Vercel environment variables

Set all required variables in Vercel Project Settings -> Environment Variables for Preview + Production:

- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `NEON_DATABASE_URL`
- `ADMIN_EMAILS`
- `PROMPT_RESTORE_WINDOW_DAYS`
- `ENABLE_AUTH_REQUIRED`
- `ENABLE_WORKSPACES`
- `ENABLE_PROMPT_SHARING`
- `ENABLE_EXTERNAL_LIBRARY`

## 5) Clerk allowed URLs

In Clerk Dashboard, configure:

- Allowed redirect/base URL for production domain
- Allowed redirect/base URL for preview/local (`http://localhost:3000`)

## 6) Verify before deploy

```bash
npm run lint
npm run test
npm run build
npm run verify:deploy-target
```

Then deploy:

```bash
npm run deploy:safe:preview
# or
npm run deploy:safe:prod
```
