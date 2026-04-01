import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { isWorkspaceEditor, isWorkspaceMember } from '@/lib/db-access'

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const scope = searchParams.get('scope') || 'mine'
  const workspaceId = searchParams.get('workspaceId') || ''

  if (scope === 'shared') {
    const prompts = await ctx.sql`
      SELECT sp.*
      FROM saved_prompts sp
      WHERE sp.deleted_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM prompt_permissions pp
          WHERE pp.prompt_id = sp.id
            AND pp.revoked_at IS NULL
            AND (
              (pp.subject_type = 'user' AND pp.subject_user_id = ${ctx.user.id})
              OR (
                pp.subject_type = 'workspace'
                AND EXISTS (
                  SELECT 1
                  FROM workspace_members wm
                  WHERE wm.workspace_id = pp.subject_workspace_id
                    AND wm.user_id = ${ctx.user.id}
                )
              )
            )
        )
      ORDER BY sp.created_at DESC
      LIMIT 100
    `
    return NextResponse.json({ prompts })
  }

  if (!workspaceId) return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 })
  if (!(await isWorkspaceMember(ctx.sql, workspaceId, ctx.user.id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  if (scope === 'team') {
    const prompts = await ctx.sql`
      SELECT *
      FROM saved_prompts
      WHERE workspace_id = ${workspaceId}
        AND visibility = 'workspace'
        AND owner_user_id <> ${ctx.user.id}
        AND deleted_at IS NULL
      ORDER BY created_at DESC
      LIMIT 100
    `
    return NextResponse.json({ prompts })
  }

  const prompts = await ctx.sql`
    SELECT *
    FROM saved_prompts
    WHERE workspace_id = ${workspaceId}
      AND owner_user_id = ${ctx.user.id}
      AND deleted_at IS NULL
    ORDER BY created_at DESC
    LIMIT 100
  `
  return NextResponse.json({ prompts })
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({}))

  const workspaceId = typeof body?.workspace_id === 'string' ? body.workspace_id : ''
  if (!workspaceId) return NextResponse.json({ error: 'workspace_id is required' }, { status: 400 })

  if (!(await isWorkspaceEditor(ctx.sql, workspaceId, ctx.user.id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const title = typeof body?.title === 'string' && body.title.trim() ? body.title.trim() : 'Untitled'
  const originalPrompt = typeof body?.original_prompt === 'string' ? body.original_prompt : ''
  if (!originalPrompt.trim()) return NextResponse.json({ error: 'original_prompt is required' }, { status: 400 })
  const visibility =
    body?.visibility === 'workspace' || body?.visibility === 'unlisted_link' || body?.visibility === 'private'
      ? body.visibility
      : 'private'

  const inserted = await ctx.sql`
    INSERT INTO saved_prompts (
      user_id,
      owner_user_id,
      workspace_id,
      title,
      original_prompt,
      improved_prompt,
      prep_score,
      model,
      input_tokens,
      output_tokens,
      estimated_cost,
      warnings,
      suggestions,
      tags,
      category,
      is_favorite,
      visibility,
      created_by,
      updated_by
    )
    VALUES (
      ${typeof body?.user_id === 'string' ? body.user_id : null},
      ${ctx.user.id},
      ${workspaceId},
      ${title},
      ${originalPrompt},
      ${typeof body?.improved_prompt === 'string' ? body.improved_prompt : null},
      ${Number.isFinite(body?.prep_score) ? Number(body.prep_score) : 0},
      ${typeof body?.model === 'string' ? body.model : 'anthropic:sonnet'},
      ${Number.isFinite(body?.input_tokens) ? Number(body.input_tokens) : 0},
      ${Number.isFinite(body?.output_tokens) ? Number(body.output_tokens) : 0},
      ${Number.isFinite(body?.estimated_cost) ? Number(body.estimated_cost) : 0},
      ${Array.isArray(body?.warnings) ? body.warnings : []},
      ${Array.isArray(body?.suggestions) ? body.suggestions : []},
      ${Array.isArray(body?.tags) ? body.tags : []},
      ${typeof body?.category === 'string' ? body.category : 'general'},
      ${Boolean(body?.is_favorite)},
      ${visibility},
      ${ctx.user.id},
      ${ctx.user.id}
    )
    RETURNING *
  `

  return NextResponse.json({ prompt: inserted[0] || null })
}
