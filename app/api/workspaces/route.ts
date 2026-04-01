import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { writeAuditEvent } from '@/lib/audit'

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const workspaces = await ctx.sql<{
    id: string
    type: 'personal' | 'team'
    name: string
    owner_user_id: string
    created_at: string
    updated_at: string
    role: string
  }[]>`
    SELECT
      w.id,
      w.type,
      w.name,
      w.owner_user_id,
      w.created_at,
      w.updated_at,
      wm.role
    FROM workspace_members wm
    INNER JOIN workspaces w ON w.id = wm.workspace_id
    WHERE wm.user_id = ${ctx.user.id}
    ORDER BY w.created_at DESC
  `

  return NextResponse.json({ workspaces })
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : 'New Team'
  const type = 'team'

  const created = await ctx.sql<{
    id: string
    type: 'personal' | 'team'
    name: string
    owner_user_id: string
    created_at: string
    updated_at: string
  }[]>`
    INSERT INTO workspaces (type, name, owner_user_id)
    VALUES (${type}, ${name}, ${ctx.user.id})
    RETURNING id, type, name, owner_user_id, created_at, updated_at
  `

  if (!created[0]) {
    return NextResponse.json({ error: 'Cannot create workspace' }, { status: 500 })
  }

  await ctx.sql`
    INSERT INTO workspace_members (workspace_id, user_id, role, created_by)
    VALUES (${created[0].id}, ${ctx.user.id}, 'owner', ${ctx.user.id})
    ON CONFLICT (workspace_id, user_id)
    DO UPDATE SET role = 'owner'
  `

  await writeAuditEvent(ctx.sql, {
    actorUserId: ctx.user.id,
    eventType: 'workspace.create',
    entityType: 'workspace',
    entityId: created[0].id,
    metadata: { type, name },
  })

  return NextResponse.json({ workspace: { ...created[0], role: 'owner' } })
}
