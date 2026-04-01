import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { canUserEditPrompt } from '@/lib/db-access'

type Params = { params: { id: string } }

export async function PATCH(req: NextRequest, { params }: Params) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await canUserEditPrompt(ctx.sql, params.id, ctx.user.id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const mode = typeof body?.mode === 'string' ? body.mode : ''

  if (mode === 'favorite') {
    const isFavorite = Boolean(body?.is_favorite)
    const updated = await ctx.sql`
      UPDATE saved_prompts
      SET is_favorite = ${isFavorite}, updated_by = ${ctx.user.id}, updated_at = NOW()
      WHERE id = ${params.id}
      RETURNING id, is_favorite
    `
    return NextResponse.json({ prompt: updated[0] || null })
  }

  return NextResponse.json({ error: 'Unsupported patch mode' }, { status: 400 })
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await canUserEditPrompt(ctx.sql, params.id, ctx.user.id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const updated = await ctx.sql<{ id: string; title: string }[]>`
    UPDATE saved_prompts
    SET deleted_at = NOW(), updated_by = ${ctx.user.id}, updated_at = NOW()
    WHERE id = ${params.id}
      AND deleted_at IS NULL
    RETURNING id, title
  `

  if (!updated[0]) return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
  return NextResponse.json({ ok: true, prompt: updated[0] })
}
