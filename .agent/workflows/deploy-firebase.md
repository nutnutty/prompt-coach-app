# /deploy-firebase

Use this workflow to ship `claude-efficiency-coach` after hard gates pass.

## Repo profile

- Stack: `Next.js web application, Tailwind CSS, TypeScript, Supabase`
- Stack key: `nextjs-webapp`
- Detected deploy target: `vercel`
- Package manager: `npm`
- Progression source: `PROJECT_PROGRESSION.md`

## Verification commands

- Install: `npm ci`
- Build: `npm run build`
- Lint: `npm run lint`
- Typecheck: detect the repo-native command
- Test: detect the repo-native command

## Steps

1. Review the progression source before deployment and confirm the current phase.
2. Run the detected hard gates above in the strongest practical order for this stack.
3. Adapt the final deploy step to the real platform:

- Package manager: `npm`
- Preferred deploy path: `vercel --prod` or the repository's linked Vercel flow.
- Run `npm run build` before deployment.

4. Record deployment outcome and blockers in the progression source instead of inventing a second status document.

## Do not do

- Do not create duplicate progression files.
- Do not deploy around failed hard gates.
- Do not invent missing infrastructure.
