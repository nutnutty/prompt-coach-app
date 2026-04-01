import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-api'
import { checksumOf } from '@/lib/csv'
import { createServiceRoleClient } from '@/lib/supabase'

const GUIDE_RAW_URL = 'https://raw.githubusercontent.com/dair-ai/Prompt-Engineering-Guide/main/README.md'

function extractSections(markdown: string): Array<{ title: string; content: string; nodeKey: string; category: string }> {
  const lines = markdown.split('\n')
  const sections: Array<{ title: string; content: string; nodeKey: string; category: string }> = []

  let currentTitle = 'Overview'
  let currentCategory = 'overview'
  let buffer: string[] = []

  const flush = () => {
    const content = buffer.join('\n').trim()
    if (!content) return
    const keyBase = `${currentCategory}:${currentTitle}`
    const nodeKey = checksumOf(keyBase).slice(0, 24)
    sections.push({ title: currentTitle, content, nodeKey, category: currentCategory })
  }

  for (const line of lines) {
    const headingMatch = line.match(/^(##+)[\t ]+(.+)$/)
    if (headingMatch) {
      flush()
      currentTitle = headingMatch[2].replace(/#/g, '').trim()
      currentCategory = currentTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 48) || 'section'
      buffer = []
      continue
    }
    buffer.push(line)
  }

  flush()
  return sections
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  const admin = createServiceRoleClient()
  const actorUserId = auth.ctx.user.id

  const sourceResult = await admin
    .from('source_registry')
    .upsert({
      source_key: 'dair_prompt_engineering_guide',
      name: 'DAIR Prompt Engineering Guide',
      source_type: 'research_repo',
      base_url: 'https://github.com/dair-ai/Prompt-Engineering-Guide',
      license: 'MIT',
      last_verified_at: new Date().toISOString(),
    })
    .select('id')
    .single()

  if (sourceResult.error || !sourceResult.data) {
    return NextResponse.json({ error: sourceResult.error?.message || 'Cannot upsert source registry' }, { status: 500 })
  }

  const ingestRun = await admin
    .from('content_ingest_runs')
    .insert({ source_key: 'dair_prompt_engineering_guide', status: 'running', created_by: actorUserId })
    .select('id')
    .single()

  const ingestRunId = ingestRun.data?.id || null

  try {
    const response = await fetch(GUIDE_RAW_URL, { cache: 'no-store' })
    if (!response.ok) throw new Error(`Failed to fetch guide (${response.status})`)

    const markdown = await response.text()
    const sections = extractSections(markdown)

    const existing = await admin
      .from('guide_knowledge_nodes')
      .select('id, node_key')
      .eq('source_id', sourceResult.data.id)

    const existingNodeKeys = new Set((existing.data || []).map(item => item.node_key))

    let insertedCount = 0
    let updatedCount = 0

    for (const section of sections) {
      const payload = {
        source_id: sourceResult.data.id,
        node_key: section.nodeKey,
        title: section.title,
        category: section.category,
        content_md: section.content,
        provider_tags: ['openai', 'anthropic', 'google', 'meta'],
        moderation_status: 'safe',
        source_url: GUIDE_RAW_URL,
        license: 'MIT',
        last_verified_at: new Date().toISOString(),
      }

      if (existingNodeKeys.has(section.nodeKey)) {
        const { error } = await admin.from('guide_knowledge_nodes').update(payload).eq('node_key', section.nodeKey)
        if (error) throw error
        updatedCount += 1
      } else {
        const { error } = await admin.from('guide_knowledge_nodes').insert(payload)
        if (error) throw error
        insertedCount += 1
      }
    }

    if (ingestRunId) {
      await admin
        .from('content_ingest_runs')
        .update({
          status: 'success',
          inserted_count: insertedCount,
          updated_count: updatedCount,
          skipped_count: 0,
          error_count: 0,
          notes: `Imported from ${GUIDE_RAW_URL}`,
        })
        .eq('id', ingestRunId)
    }

    await admin.from('audit_events').insert({
      actor_user_id: actorUserId,
      event_type: 'ingest.prompt_guide',
      entity_type: 'content_ingest_runs',
      entity_id: ingestRunId,
      metadata: {
        inserted_count: insertedCount,
        updated_count: updatedCount,
      },
    })

    return NextResponse.json({ ok: true, insertedCount, updatedCount, source: 'dair_prompt_engineering_guide' })
  } catch (error) {
    if (ingestRunId) {
      await admin
        .from('content_ingest_runs')
        .update({
          status: 'failed',
          error_count: 1,
          notes: error instanceof Error ? error.message : 'Unknown ingest error',
        })
        .eq('id', ingestRunId)
    }

    return NextResponse.json({ error: error instanceof Error ? error.message : 'Ingest failed' }, { status: 500 })
  }
}
