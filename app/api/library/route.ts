import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/server-auth'
import { FEATURE_FLAGS } from '@/lib/flags'

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!FEATURE_FLAGS.externalLibrary) return NextResponse.json({ items: [] })

  const items = await ctx.sql`
    SELECT
      id,
      title,
      prompt_text,
      type,
      for_devs,
      contributor,
      language,
      source_url,
      license,
      moderation_status,
      last_verified_at
    FROM prompt_library_items
    WHERE moderation_status = 'safe'
    ORDER BY updated_at DESC
    LIMIT 300
  `

  return NextResponse.json({ items })
}
