import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, isSupabaseConfigured } from '@/lib/supabase'

export async function GET(_req: NextRequest, { params }: { params: { token: string } }) {
  if (!isSupabaseConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 })
  }

  let admin
  try {
    admin = createServiceRoleClient()
  } catch (error) {
    return NextResponse.json({ error: 'Service role is not configured' }, { status: 500 })
  }

  const token = params.token?.trim()
  if (!token) return NextResponse.json({ error: 'Invalid token' }, { status: 400 })

  const { data: link, error: linkError } = await admin
    .from('prompt_share_links')
    .select('id, prompt_id, permission, expires_at, revoked_at')
    .eq('token', token)
    .single()

  if (linkError || !link) return NextResponse.json({ error: 'Link not found' }, { status: 404 })

  if (link.revoked_at) return NextResponse.json({ error: 'Link revoked' }, { status: 410 })
  if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: 'Link expired' }, { status: 410 })
  }

  const { data: prompt, error: promptError } = await admin
    .from('saved_prompts')
    .select('id, title, original_prompt, improved_prompt, prep_score, model, visibility, updated_at, deleted_at')
    .eq('id', link.prompt_id)
    .single()

  if (promptError || !prompt || prompt.deleted_at) {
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
