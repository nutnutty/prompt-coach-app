import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { writeAuditEvent } from '@/lib/audit'

async function loadWorkspaces(ctx: NonNullable<Awaited<ReturnType<typeof getAuthContext>>>) {
  const { data, error } = await ctx.client
    .from('workspace_members')
    .select('role, workspaces(id, name, type, owner_user_id, created_at, updated_at)')
    .eq('user_id', ctx.user.id)

  if (error) throw error
  return (data || []).map((row: any) => ({
    role: row.role,
    ...(row.workspaces || {}),
  }))
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const legacyUserId = typeof body?.legacyUserId === 'string' ? body.legacyUserId.trim() : ''
  const locale = body?.locale === 'en' ? 'en' : 'th'

  await ctx.client.from('profiles').upsert({
    id: ctx.user.id,
    email: ctx.user.email || null,
    locale,
    updated_at: new Date().toISOString(),
  })

  const existingPersonal = await ctx.client
    .from('workspaces')
    .select('id, name, type')
    .eq('owner_user_id', ctx.user.id)
    .eq('type', 'personal')
    .limit(1)
    .maybeSingle()

  let personalWorkspaceId = existingPersonal.data?.id as string | undefined

  if (!personalWorkspaceId) {
    const created = await ctx.client
      .from('workspaces')
      .insert({
        type: 'personal',
        name: `${ctx.user.email || 'User'} Personal`,
        owner_user_id: ctx.user.id,
      })
      .select('id')
      .single()

    if (created.error || !created.data?.id) {
      return NextResponse.json({ error: created.error?.message || 'Cannot create personal workspace' }, { status: 500 })
    }

    personalWorkspaceId = created.data.id

    await ctx.client.from('workspace_members').upsert({
      workspace_id: personalWorkspaceId,
      user_id: ctx.user.id,
      role: 'owner',
      created_by: ctx.user.id,
    })
  } else {
    await ctx.client.from('workspace_members').upsert({
      workspace_id: personalWorkspaceId,
      user_id: ctx.user.id,
      role: 'owner',
      created_by: ctx.user.id,
    })
  }

  if (legacyUserId) {
    await ctx.client.from('legacy_user_mappings').upsert({
      legacy_user_id: legacyUserId,
      user_id: ctx.user.id,
    })

    await ctx.client
      .from('saved_prompts')
      .update({
        owner_user_id: ctx.user.id,
        workspace_id: personalWorkspaceId,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      })
      .is('owner_user_id', null)
      .eq('user_id', legacyUserId)
  }

  const workspaces = await loadWorkspaces(ctx)

  await writeAuditEvent(ctx.client, {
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
