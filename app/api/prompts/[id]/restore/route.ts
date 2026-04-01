import { NextRequest, NextResponse } from 'next/server'
import { writeAuditEvent } from '@/lib/audit'
import { getAuthContext } from '@/lib/server-auth'
import { createServiceRoleClient } from '@/lib/supabase'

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

  let admin
  try {
    admin = createServiceRoleClient()
  } catch {
    return NextResponse.json({ error: 'Service role is not configured' }, { status: 500 })
  }

  const promptResult = await admin
    .from('saved_prompts')
    .select('id, owner_user_id, workspace_id, deleted_at')
    .eq('id', params.id)
    .single()

  if (promptResult.error || !promptResult.data) {
    return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
  }

  const prompt = promptResult.data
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
    const membership = await ctx.client
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', prompt.workspace_id)
      .eq('user_id', ctx.user.id)
      .maybeSingle()
    allowed = canManageRole(membership.data?.role)
  }

  if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const restored = await admin
    .from('saved_prompts')
    .update({
      deleted_at: null,
      updated_by: ctx.user.id,
    })
    .eq('id', params.id)
    .not('deleted_at', 'is', null)
    .select('id')
    .single()

  if (restored.error || !restored.data) {
    return NextResponse.json({ error: restored.error?.message || 'Cannot restore prompt' }, { status: 500 })
  }

  await writeAuditEvent(ctx.client, {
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
