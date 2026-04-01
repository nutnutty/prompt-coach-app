import { NextRequest, NextResponse } from 'next/server'
import { getSql, isNeonConfigured } from '@/lib/neon'

export async function GET(_req: NextRequest, { params }: { params: { token: string } }) {
  if (!isNeonConfigured) {
    return NextResponse.json({ error: 'Database is not configured' }, { status: 500 })
  }

  const sql = getSql()
  const token = params.token?.trim()
  if (!token) return NextResponse.json({ error: 'Invalid token' }, { status: 400 })

  const links = await sql<{
    id: string
    prompt_id: string
    permission: 'view' | 'comment' | 'edit'
    expires_at: string | null
    revoked_at: string | null
  }[]>`
    SELECT id, prompt_id, permission, expires_at, revoked_at
    FROM prompt_share_links
    WHERE token = ${token}
    LIMIT 1
  `

  const link = links[0]
  if (!link) return NextResponse.json({ error: 'Link not found' }, { status: 404 })

  if (link.revoked_at) return NextResponse.json({ error: 'Link revoked' }, { status: 410 })
  if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: 'Link expired' }, { status: 410 })
  }

  const prompts = await sql<{
    id: string
    title: string
    original_prompt: string
    improved_prompt: string | null
    prep_score: number
    model: string
    visibility: string
    updated_at: string
    deleted_at: string | null
  }[]>`
    SELECT id, title, original_prompt, improved_prompt, prep_score, model, visibility, updated_at, deleted_at
    FROM saved_prompts
    WHERE id = ${link.prompt_id}
    LIMIT 1
  `

  const prompt = prompts[0]
  if (!prompt || prompt.deleted_at) {
    return NextResponse.json({ error: 'Prompt not found' }, { status: 404 })
  }

  return NextResponse.json({
    prompt: {
      id: prompt.id,
      title: prompt.title,
      original_prompt: prompt.original_prompt,
      improved_prompt: prompt.improved_prompt,
      prep_score: prompt.prep_score,
      model: prompt.model,
      visibility: prompt.visibility,
      updated_at: prompt.updated_at,
    },
    permission: link.permission,
  })
}
