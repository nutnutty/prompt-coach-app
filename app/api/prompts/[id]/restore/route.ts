import { NextRequest, NextResponse } from 'next/server'
import { writeAuditEvent } from '@/lib/audit'
import { getAuthContext } from '@/lib/server-auth'
import { getWorkspaceRole } from '@/lib/db-access'

type Params = { params: { id: string } }

function restoreWindowDays(): number {
  const raw = Number(process.env.PROMPT_RESTORE_WINDOW_DAYS || '30')
  if (!Number.isFinite(raw)) return 30
  return Math.max(1, Math.min(90, Math.trunc(raw)))
}

function canManageRole(role: unknown): boolean {
  return role === 'owner' || role === 'admin'
}

export async function POST(req: NextRequest, { params }: Params) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const promptRows = await ctx.sql<{
    id: string
    owner_user_id: string
    workspace_id: string
    deleted_at: string | null
  }[]>`
    SELECT id, owner_user_id, workspace_id, deleted_at
    FROM saved_prompts
    WHERE id = ${params.id}
    LIMIT 1
  `

  const prompt = promptRows[0]
  if (!prompt) {
    return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
  }

  if (!prompt.deleted_at) {
    return NextResponse.json({ error: 'Prompt is not deleted' }, { status: 400 })
  }

  const deletedAt = new Date(prompt.deleted_at).getTime()
  if (!Number.isFinite(deletedAt)) {
    return NextResponse.json({ error: 'Invalid deleted timestamp' }, { status: 400 })
  }

  const maxAgeMs = restoreWindowDays() * 24 * 60 * 60 * 1000
  if (Date.now() - deletedAt > maxAgeMs) {
    return NextResponse.json({ error: 'Restore window expired' }, { status: 410 })
  }

  let allowed = prompt.owner_user_id === ctx.user.id
  if (!allowed && prompt.workspace_id) {
    const role = await getWorkspaceRole(ctx.sql, prompt.workspace_id, ctx.user.id)
    allowed = canManageRole(role)
  }

  if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  await ctx.sql`
    UPDATE saved_prompts
    SET deleted_at = NULL, updated_by = ${ctx.user.id}, updated_at = NOW()
    WHERE id = ${params.id}
      AND deleted_at IS NOT NULL
  `

  await writeAuditEvent(ctx.sql, {
    actorUserId: ctx.user.id,
    eventType: 'prompt.restore',
    entityType: 'prompt',
    entityId: params.id,
    metadata: {
      restore_window_days: restoreWindowDays(),
    },
  })

  return NextResponse.json({ ok: true, promptId: params.id })
}
