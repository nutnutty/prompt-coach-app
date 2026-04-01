import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { writeAuditEvent } from '@/lib/audit'
import { PromptPermission, PromptVisibility } from '@/lib/db-types'
import { canUserEditPrompt } from '@/lib/db-access'

const PERMISSIONS: PromptPermission[] = ['view', 'comment', 'edit']
const VISIBILITY: PromptVisibility[] = ['private', 'workspace', 'unlisted_link']

type Params = { params: { id: string } }

function randomToken(): string {
  return crypto.randomBytes(24).toString('base64url')
}

export async function POST(req: NextRequest, { params }: Params) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  if (!(await canUserEditPrompt(ctx.sql, params.id, ctx.user.id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const mode = typeof body?.mode === 'string' ? body.mode : 'create_link'
  const permission: PromptPermission = PERMISSIONS.includes(body?.permission) ? body.permission : 'view'

  if (mode === 'list_links') {
    const links = await ctx.sql<{
      id: string
      prompt_id: string
      token: string
      permission: PromptPermission
      expires_at: string | null
      revoked_at: string | null
      created_at: string
    }[]>`
      SELECT id, prompt_id, token, permission, expires_at, revoked_at, created_at
      FROM prompt_share_links
      WHERE prompt_id = ${params.id}
        AND revoked_at IS NULL
      ORDER BY created_at DESC
      LIMIT 50
    `

    return NextResponse.json({ links })
  }

  if (mode === 'create_link') {
    const expiresInDays = Number.isFinite(body?.expiresInDays) ? Math.max(1, Math.min(90, Number(body.expiresInDays))) : 7
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString()
    const token = randomToken()

    const inserted = await ctx.sql<{
      id: string
      prompt_id: string
      token: string
      permission: PromptPermission
      expires_at: string | null
      revoked_at: string | null
      created_at: string
    }[]>`
      INSERT INTO prompt_share_links (prompt_id, token, permission, expires_at, created_by)
      VALUES (${params.id}, ${token}, ${permission}, ${expiresAt}, ${ctx.user.id})
      RETURNING id, prompt_id, token, permission, expires_at, revoked_at, created_at
    `

    if (!inserted[0]) {
      return NextResponse.json({ error: 'Cannot create share link' }, { status: 500 })
    }

    await ctx.sql`
      UPDATE saved_prompts
      SET visibility = 'unlisted_link', updated_by = ${ctx.user.id}, updated_at = NOW()
      WHERE id = ${params.id}
    `

    await writeAuditEvent(ctx.sql, {
      actorUserId: ctx.user.id,
      eventType: 'prompt.share.link.create',
      entityType: 'prompt',
      entityId: params.id,
      metadata: { permission, expires_in_days: expiresInDays },
    })

    return NextResponse.json({
      ok: true,
      shareLink: inserted[0],
      publicUrl: `/shared/${inserted[0].token}`,
    })
  }

  if (mode === 'revoke_link') {
    const linkId = typeof body?.linkId === 'string' ? body.linkId : ''
    const token = typeof body?.token === 'string' ? body.token : ''

    if (!linkId && !token) {
      return NextResponse.json({ error: 'linkId or token is required' }, { status: 400 })
    }

    if (linkId) {
      await ctx.sql`
        UPDATE prompt_share_links
        SET revoked_at = NOW()
        WHERE prompt_id = ${params.id}
          AND id = ${linkId}
      `
    } else {
      await ctx.sql`
        UPDATE prompt_share_links
        SET revoked_at = NOW()
        WHERE prompt_id = ${params.id}
          AND token = ${token}
      `
    }

    await writeAuditEvent(ctx.sql, {
      actorUserId: ctx.user.id,
      eventType: 'prompt.share.link.revoke',
      entityType: 'prompt',
      entityId: params.id,
      metadata: { link_id: linkId || null, token: token ? '[REDACTED]' : null },
    })

    return NextResponse.json({ ok: true })
  }

  if (mode === 'grant_user' || mode === 'grant_workspace') {
    const subjectType = mode === 'grant_user' ? 'user' : 'workspace'
    const subjectUserId = subjectType === 'user' && typeof body?.subjectUserId === 'string' ? body.subjectUserId : null
    const subjectWorkspaceId = subjectType === 'workspace' && typeof body?.subjectWorkspaceId === 'string' ? body.subjectWorkspaceId : null

    if ((subjectType === 'user' && !subjectUserId) || (subjectType === 'workspace' && !subjectWorkspaceId)) {
      return NextResponse.json({ error: 'Missing target subject id' }, { status: 400 })
    }

    if (subjectType === 'user') {
      await ctx.sql`
        INSERT INTO prompt_permissions (
          prompt_id,
          subject_type,
          subject_user_id,
          subject_workspace_id,
          permission,
          created_by,
          revoked_at
        )
        VALUES (
          ${params.id},
          'user',
          ${subjectUserId},
          NULL,
          ${permission},
          ${ctx.user.id},
          NULL
        )
        ON CONFLICT (prompt_id, subject_user_id)
        WHERE subject_type = 'user' AND revoked_at IS NULL
        DO UPDATE SET permission = EXCLUDED.permission, revoked_at = NULL, created_by = EXCLUDED.created_by
      `
    } else {
      await ctx.sql`
        INSERT INTO prompt_permissions (
          prompt_id,
          subject_type,
          subject_user_id,
          subject_workspace_id,
          permission,
          created_by,
          revoked_at
        )
        VALUES (
          ${params.id},
          'workspace',
          NULL,
          ${subjectWorkspaceId},
          ${permission},
          ${ctx.user.id},
          NULL
        )
        ON CONFLICT (prompt_id, subject_workspace_id)
        WHERE subject_type = 'workspace' AND revoked_at IS NULL
        DO UPDATE SET permission = EXCLUDED.permission, revoked_at = NULL, created_by = EXCLUDED.created_by
      `
    }

    await writeAuditEvent(ctx.sql, {
      actorUserId: ctx.user.id,
      eventType: 'prompt.permission.grant',
      entityType: 'prompt',
      entityId: params.id,
      metadata: {
        subject_type: subjectType,
        subject_user_id: subjectUserId,
        subject_workspace_id: subjectWorkspaceId,
        permission,
      },
    })

    return NextResponse.json({ ok: true })
  }

  if (mode === 'set_visibility') {
    const visibility: PromptVisibility = VISIBILITY.includes(body?.visibility) ? body.visibility : 'private'
    await ctx.sql`
      UPDATE saved_prompts
      SET visibility = ${visibility}, updated_by = ${ctx.user.id}, updated_at = NOW()
      WHERE id = ${params.id}
    `

    if (visibility === 'private') {
      await ctx.sql`
        UPDATE prompt_share_links
        SET revoked_at = NOW()
        WHERE prompt_id = ${params.id}
          AND revoked_at IS NULL
      `
    }

    await writeAuditEvent(ctx.sql, {
      actorUserId: ctx.user.id,
      eventType: 'prompt.visibility.set',
      entityType: 'prompt',
      entityId: params.id,
      metadata: { visibility },
    })

    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unsupported share mode' }, { status: 400 })
}
