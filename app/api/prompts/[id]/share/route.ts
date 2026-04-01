import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { writeAuditEvent } from '@/lib/audit'
import { PromptPermission, PromptVisibility } from '@/lib/supabase'

const PERMISSIONS: PromptPermission[] = ['view', 'comment', 'edit']
const VISIBILITY: PromptVisibility[] = ['private', 'workspace', 'unlisted_link']

type Params = { params: { id: string } }

function randomToken(): string {
  return crypto.randomBytes(24).toString('base64url')
}

async function canEditPrompt(
  ctx: NonNullable<Awaited<ReturnType<typeof getAuthContext>>>,
  promptId: string
): Promise<boolean> {
  const { data, error } = await ctx.client.rpc('can_user_edit_prompt', { pid: promptId })
  if (error) return false
  return Boolean(data)
}

export async function POST(req: NextRequest, { params }: Params) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  if (!(await canEditPrompt(ctx, params.id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const mode = typeof body?.mode === 'string' ? body.mode : 'create_link'
  const permission: PromptPermission = PERMISSIONS.includes(body?.permission) ? body.permission : 'view'

  if (mode === 'list_links') {
    const { data, error } = await ctx.client
      .from('prompt_share_links')
      .select('id, prompt_id, token, permission, expires_at, revoked_at, created_at')
      .eq('prompt_id', params.id)
      .is('revoked_at', null)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ links: data || [] })
  }

  if (mode === 'create_link') {
    const expiresInDays = Number.isFinite(body?.expiresInDays) ? Math.max(1, Math.min(90, Number(body.expiresInDays))) : 7
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString()
    const token = randomToken()

    const inserted = await ctx.client
      .from('prompt_share_links')
      .insert({
        prompt_id: params.id,
        token,
        permission,
        expires_at: expiresAt,
        created_by: ctx.user.id,
      })
      .select('id, prompt_id, token, permission, expires_at, revoked_at, created_at')
      .single()

    if (inserted.error || !inserted.data) {
      return NextResponse.json({ error: inserted.error?.message || 'Cannot create share link' }, { status: 500 })
    }

    await ctx.client
      .from('saved_prompts')
      .update({ visibility: 'unlisted_link', updated_by: ctx.user.id })
      .eq('id', params.id)

    await writeAuditEvent(ctx.client, {
      actorUserId: ctx.user.id,
      eventType: 'prompt.share.link.create',
      entityType: 'prompt',
      entityId: params.id,
      metadata: { permission, expires_in_days: expiresInDays },
    })

    return NextResponse.json({
      ok: true,
      shareLink: inserted.data,
      publicUrl: `/shared/${inserted.data.token}`,
    })
  }

  if (mode === 'revoke_link') {
    const linkId = typeof body?.linkId === 'string' ? body.linkId : ''
    const token = typeof body?.token === 'string' ? body.token : ''

    if (!linkId && !token) {
      return NextResponse.json({ error: 'linkId or token is required' }, { status: 400 })
    }

    let query = ctx.client.from('prompt_share_links').update({ revoked_at: new Date().toISOString() }).eq('prompt_id', params.id)
    if (linkId) query = query.eq('id', linkId)
    if (token) query = query.eq('token', token)

    const { error } = await query
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await writeAuditEvent(ctx.client, {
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

    const { error } = await ctx.client.from('prompt_permissions').upsert({
      prompt_id: params.id,
      subject_type: subjectType,
      subject_user_id: subjectUserId,
      subject_workspace_id: subjectWorkspaceId,
      permission,
      created_by: ctx.user.id,
      revoked_at: null,
    })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await writeAuditEvent(ctx.client, {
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
    const { error } = await ctx.client
      .from('saved_prompts')
      .update({ visibility, updated_by: ctx.user.id })
      .eq('id', params.id)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    await writeAuditEvent(ctx.client, {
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
