# Access Control + IDOR Runtime Test Checklist

Use this checklist against a staging deployment running Clerk auth + Neon database with `neon-schema.sql`.

## Test accounts

Create at least two users:

- User A (owner of workspace/prompt)
- User B (non-member, then member with varying roles)

## Mandatory security checks

1. Cross-user prompt read protection
- Sign in as User A, create a private prompt.
- Sign in as User B, probe prompt IDs via API (`GET /api/prompts`, direct `/api/prompts/{id}` if added later, share endpoints).
- Expected: User B never sees User A private prompt.

2. Cross-user prompt mutation protection
- User B attempts `POST /api/prompts/{promptId}/share` for User A private prompt.
- User B attempts `PATCH/DELETE /api/prompts/{promptId}`.
- Expected: `403 Forbidden`.

3. Workspace role enforcement
- Add User B to A's team workspace as `viewer`.
- User B attempts edit/share/delete.
- Expected: cannot edit/share/delete.
- Upgrade to `editor` and retest edit behavior for `workspace`-visible prompts.
- Upgrade to `admin` and retest member management.

4. Link share expiry and revoke
- User A creates share link with short expiry.
- Access before expiry works.
- Revoke link; access must fail immediately (`410`).
- Set prompt visibility back to `private`; all active links should be revoked.

5. IDOR path hardening
- Probe random IDs for:
  - `/api/prompts/{id}/share`
  - `/api/prompts/{id}/restore`
  - `/api/workspaces/{id}/members`
- Expected: no data leakage, only `401/403/404`.

6. Soft-delete restore window
- Delete prompt and restore within window (`PROMPT_RESTORE_WINDOW_DAYS`, default 30).
- Attempt restore after simulated expiry.
- Expected: restore blocked with `410`.

7. Admin route isolation
- Non-admin account calls:
  - `/api/admin/ingest/prompts-chat`
  - `/api/admin/ingest/prompt-guide`
  - `/api/admin/refresh/provider-rules`
- Expected: `403`.

## Audit verification

After each scenario, verify `audit_events` contains expected records:

- `prompt.share.link.create`
- `prompt.share.link.revoke`
- `workspace.member.*`
- `prompt.restore`
- `auth.bootstrap`
- ingest + provider refresh events

Ensure sensitive fields are redacted in metadata (`original_prompt`, `improved_prompt`, `prompt_text`).
