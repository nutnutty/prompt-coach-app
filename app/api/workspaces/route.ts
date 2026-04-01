import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { writeAuditEvent } from '@/lib/audit'

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await ctx.client
    .from('workspace_members')
    .select('role, workspaces(id, type, name, owner_user_id, created_at, updated_at)')
    .eq('user_id', ctx.user.id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const workspaces = (data || []).map((row: any) => ({
    role: row.role,
    ...(row.workspaces || {}),
  }))

  return NextResponse.json({ workspaces })
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : 'New Team'
  const type = body?.type === 'personal' ? 'personal' : 'team'

  const created = await ctx.client
    .from('workspaces')
    .insert({
      type,
      name,
      owner_user_id: ctx.user.id,
    })
    .select('id, type, name, owner_user_id, created_at, updated_at')
    .single()

  if (created.error || !created.data) {
    return NextResponse.json({ error: created.error?.message || 'Cannot create workspace' }, { status: 500 })
  }

  const membership = await ctx.client.from('workspace_members').insert({
    workspace_id: created.data.id,
    user_id: ctx.user.id,
    role: 'owner',
    created_by: ctx.user.id,
  })

  if (membership.error) {
    return NextResponse.json({ error: membership.error.message }, { status: 500 })
  }

  await writeAuditEvent(ctx.client, {
    actorUserId: ctx.user.id,
    eventType: 'workspace.create',
    entityType: 'workspace',
    entityId: created.data.id,
    metadata: { type, name },
  })

  return NextResponse.json({ workspace: { ...created.data, role: 'owner' } })
}
