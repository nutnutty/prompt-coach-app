import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { writeAuditEvent } from '@/lib/audit'

type WorkspaceRow = {
  id: string
  name: string
  type: 'personal' | 'team'
  owner_user_id: string
  created_at: string
  updated_at: string
  role: string
}

async function loadWorkspaces(userId: string, sql: NonNullable<Awaited<ReturnType<typeof getAuthContext>>>['sql']) {
  const rows = await sql<WorkspaceRow[]>`
    SELECT
      w.id,
      w.name,
      w.type,
      w.owner_user_id,
      w.created_at,
      w.updated_at,
      wm.role
    FROM workspace_members wm
    INNER JOIN workspaces w ON w.id = wm.workspace_id
    WHERE wm.user_id = ${userId}
    ORDER BY w.created_at DESC
  `

  return rows.map(row => ({
    id: row.id,
    name: row.name,
    type: row.type,
    owner_user_id: row.owner_user_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    role: row.role,
  }))
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const legacyUserId = typeof body?.legacyUserId === 'string' ? body.legacyUserId.trim() : ''
  const locale = body?.locale === 'en' ? 'en' : 'th'
  const userEmail = ctx.user.email || null

  await ctx.sql`
    INSERT INTO profiles (id, email, locale, updated_at)
    VALUES (${ctx.user.id}, ${userEmail}, ${locale}, NOW())
    ON CONFLICT (id)
    DO UPDATE SET
      email = EXCLUDED.email,
      locale = EXCLUDED.locale,
      updated_at = NOW()
  `

  const existingWorkspace = await ctx.sql<{ id: string }[]>`
    SELECT id
    FROM workspaces
    WHERE owner_user_id = ${ctx.user.id}
      AND type = 'personal'
    ORDER BY created_at ASC
    LIMIT 1
  `

  let personalWorkspaceId = existingWorkspace[0]?.id

  if (!personalWorkspaceId) {
    const created = await ctx.sql<{ id: string }[]>`
      INSERT INTO workspaces (type, name, owner_user_id)
      VALUES (
        'personal',
        ${`${ctx.user.email || 'User'} Personal`},
        ${ctx.user.id}
      )
      RETURNING id
    `

    personalWorkspaceId = created[0]?.id
  }

  if (!personalWorkspaceId) {
    return NextResponse.json({ error: 'Cannot create personal workspace' }, { status: 500 })
  }

  await ctx.sql`
    INSERT INTO workspace_members (workspace_id, user_id, role, created_by)
    VALUES (${personalWorkspaceId}, ${ctx.user.id}, 'owner', ${ctx.user.id})
    ON CONFLICT (workspace_id, user_id)
    DO UPDATE SET role = 'owner'
  `

  if (legacyUserId) {
    await ctx.sql`
      INSERT INTO legacy_user_mappings (legacy_user_id, user_id)
      VALUES (${legacyUserId}, ${ctx.user.id})
      ON CONFLICT (legacy_user_id)
      DO UPDATE SET user_id = EXCLUDED.user_id
    `

    await ctx.sql`
      UPDATE saved_prompts
      SET
        owner_user_id = ${ctx.user.id},
        workspace_id = ${personalWorkspaceId},
        created_by = COALESCE(created_by, ${ctx.user.id}),
        updated_by = ${ctx.user.id},
        updated_at = NOW()
      WHERE
        user_id = ${legacyUserId}
        AND (owner_user_id IS NULL OR owner_user_id = '')
    `
  }

  const workspaces = await loadWorkspaces(ctx.user.id, ctx.sql)

  await writeAuditEvent(ctx.sql, {
    actorUserId: ctx.user.id,
    eventType: 'auth.bootstrap',
    entityType: 'user',
    entityId: ctx.user.id,
    metadata: {
      has_legacy_mapping: Boolean(legacyUserId),
      workspace_count: workspaces.length,
    },
  })

  return NextResponse.json({
    ok: true,
    user: {
      id: ctx.user.id,
      email: ctx.user.email,
    },
    defaultWorkspaceId: personalWorkspaceId,
    workspaces,
  })
}
