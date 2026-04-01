import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { writeAuditEvent } from '@/lib/audit'
import { WorkspaceRole } from '@/lib/db-types'
import { getWorkspaceRole } from '@/lib/db-access'

type Params = { params: { id: string } }

const ALLOWED_ROLES: WorkspaceRole[] = ['owner', 'admin', 'editor', 'viewer']

function ensureManager(role: WorkspaceRole | null): boolean {
  return role === 'owner' || role === 'admin'
}

async function getWorkspaceOwnerUserId(sql: NonNullable<Awaited<ReturnType<typeof getAuthContext>>>['sql'], workspaceId: string) {
  const rows = await sql<{ owner_user_id: string }[]>`
    SELECT owner_user_id
    FROM workspaces
    WHERE id = ${workspaceId}
    LIMIT 1
  `
  return rows[0]?.owner_user_id || null
}

export async function POST(req: NextRequest, { params }: Params) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const actorRole = await getWorkspaceRole(ctx.sql, params.id, ctx.user.id)
  if (!ensureManager(actorRole)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const userId = typeof body?.user_id === 'string' ? body.user_id : ''
  const role = ALLOWED_ROLES.includes(body?.role) ? body.role : 'viewer'

  if (!userId) return NextResponse.json({ error: 'user_id is required' }, { status: 400 })

  await ctx.sql`
    INSERT INTO workspace_members (workspace_id, user_id, role, created_by)
    VALUES (${params.id}, ${userId}, ${role}, ${ctx.user.id})
    ON CONFLICT (workspace_id, user_id)
    DO UPDATE SET role = EXCLUDED.role
  `

  await writeAuditEvent(ctx.sql, {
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

  const actorRole = await getWorkspaceRole(ctx.sql, params.id, ctx.user.id)
  if (!ensureManager(actorRole)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const userId = typeof body?.user_id === 'string' ? body.user_id : ''
  const role = ALLOWED_ROLES.includes(body?.role) ? body.role : null

  if (!userId || !role) return NextResponse.json({ error: 'user_id and valid role are required' }, { status: 400 })

  const ownerUserId = await getWorkspaceOwnerUserId(ctx.sql, params.id)
  if (ownerUserId && userId === ownerUserId && role !== 'owner') {
    return NextResponse.json({ error: 'Cannot demote workspace owner' }, { status: 400 })
  }

  await ctx.sql`
    UPDATE workspace_members
    SET role = ${role}
    WHERE workspace_id = ${params.id}
      AND user_id = ${userId}
  `

  await writeAuditEvent(ctx.sql, {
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

  const actorRole = await getWorkspaceRole(ctx.sql, params.id, ctx.user.id)
  if (!ensureManager(actorRole)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const userId = typeof body?.user_id === 'string' ? body.user_id : ''
  if (!userId) return NextResponse.json({ error: 'user_id is required' }, { status: 400 })

  const ownerUserId = await getWorkspaceOwnerUserId(ctx.sql, params.id)
  if (ownerUserId && userId === ownerUserId) {
    return NextResponse.json({ error: 'Cannot remove workspace owner' }, { status: 400 })
  }

  await ctx.sql`
    DELETE FROM workspace_members
    WHERE workspace_id = ${params.id}
      AND user_id = ${userId}
  `

  await writeAuditEvent(ctx.sql, {
    actorUserId: ctx.user.id,
    eventType: 'workspace.member.remove',
    entityType: 'workspace',
    entityId: params.id,
    metadata: { target_user_id: userId },
  })

  return NextResponse.json({ ok: true })
}
