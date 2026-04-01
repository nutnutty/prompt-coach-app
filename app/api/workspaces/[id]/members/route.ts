import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { writeAuditEvent } from '@/lib/audit'
import { WorkspaceRole } from '@/lib/supabase'

type Params = { params: { id: string } }

const ALLOWED_ROLES: WorkspaceRole[] = ['owner', 'admin', 'editor', 'viewer']

async function getActorRole(
  ctx: NonNullable<Awaited<ReturnType<typeof getAuthContext>>>,
  workspaceId: string
): Promise<WorkspaceRole | null> {
  const { data, error } = await ctx.client
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', ctx.user.id)
    .single()

  if (error || !data?.role) return null
  return data.role as WorkspaceRole
}

function ensureManager(role: WorkspaceRole | null): boolean {
  return role === 'owner' || role === 'admin'
}

export async function POST(req: NextRequest, { params }: Params) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const actorRole = await getActorRole(ctx, params.id)
  if (!ensureManager(actorRole)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const userId = typeof body?.user_id === 'string' ? body.user_id : ''
  const role = ALLOWED_ROLES.includes(body?.role) ? body.role : 'viewer'

  if (!userId) return NextResponse.json({ error: 'user_id is required' }, { status: 400 })

  const { error } = await ctx.client.from('workspace_members').upsert({
    workspace_id: params.id,
    user_id: userId,
    role,
    created_by: ctx.user.id,
  })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeAuditEvent(ctx.client, {
    actorUserId: ctx.user.id,
    eventType: 'workspace.member.add',
    entityType: 'workspace',
    entityId: params.id,
    metadata: { target_user_id: userId, role },
  })

  return NextResponse.json({ ok: true })
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const actorRole = await getActorRole(ctx, params.id)
  if (!ensureManager(actorRole)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const userId = typeof body?.user_id === 'string' ? body.user_id : ''
  const role = ALLOWED_ROLES.includes(body?.role) ? body.role : null

  if (!userId || !role) return NextResponse.json({ error: 'user_id and valid role are required' }, { status: 400 })

  const { error } = await ctx.client
    .from('workspace_members')
    .update({ role })
    .eq('workspace_id', params.id)
    .eq('user_id', userId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeAuditEvent(ctx.client, {
    actorUserId: ctx.user.id,
    eventType: 'workspace.member.update_role',
    entityType: 'workspace',
    entityId: params.id,
    metadata: { target_user_id: userId, role },
  })

  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const actorRole = await getActorRole(ctx, params.id)
  if (!ensureManager(actorRole)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const userId = typeof body?.user_id === 'string' ? body.user_id : ''
  if (!userId) return NextResponse.json({ error: 'user_id is required' }, { status: 400 })

  const { error } = await ctx.client
    .from('workspace_members')
    .delete()
    .eq('workspace_id', params.id)
    .eq('user_id', userId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeAuditEvent(ctx.client, {
    actorUserId: ctx.user.id,
    eventType: 'workspace.member.remove',
    entityType: 'workspace',
    entityId: params.id,
    metadata: { target_user_id: userId },
  })

  return NextResponse.json({ ok: true })
}
