# Prompt Coach Deployment Runbook (TH/EN)

## Objective

Deploy Prompt Coach without overwriting legacy production (`claude-coach-app`).

## Production split

- Legacy app: `claude-coach-app` -> `https://claude-coach.nutnutty.me`
- New app: `prompt-coach-app` -> `https://prompt-coach-app-khaki.vercel.app`
- Target custom domain (new): `prompt-coach.nutnutty.me`

## One-time setup

1. Link repository to the new project only:

```bash
npx vercel link --yes --project prompt-coach-app --scope nutnuttys-projects
```

2. Add custom domain to new project:

```bash
npx vercel domains add prompt-coach.nutnutty.me --scope nutnuttys-projects
```

3. Configure DNS at Cloudflare for `prompt-coach.nutnutty.me`:

- Record type: `A`
- Name: `prompt-coach`
- Value: `76.76.21.21`
- Proxy mode: DNS only (recommended for first verification)

4. Verify domain after propagation:

```bash
npx vercel domains inspect prompt-coach.nutnutty.me --scope nutnuttys-projects
```

## Safe release flow (every deploy)

1. Preflight target lock:

```bash
npm run verify:deploy-target
```

2. Safe production release:

```bash
npm run deploy:safe:prod
```

3. Confirm production URL:

```bash
npx vercel project ls --scope nutnuttys-projects
```

4. Smoke check:

```bash
curl -s -o /tmp/prompt-api.txt -w '%{http_code}\n' https://prompt-coach-app-khaki.vercel.app/api/workspaces
```

Expected in secure mode: `401`.

## Rollback

If new deployment fails:

1. Find previous good deployment:

```bash
npx vercel ls prompt-coach-app --scope nutnuttys-projects
```

2. Rollback to selected URL:

```bash
npx vercel rollback <deployment-url> --scope nutnuttys-projects -y
```

## TH summary

- ห้าม deploy โดยไม่ตรวจ `.vercel/project.json`
- ใช้ `npm run deploy:safe:prod` ทุกครั้ง
- แยกโดเมนเดิม (`claude-coach.nutnutty.me`) กับโดเมนใหม่ (`prompt-coach.nutnutty.me`) ชัดเจน
- ถ้ามี incident ให้ rollback ด้วย URL deployment ก่อนหน้าได้ทันที
