import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-api'
import { checksumOf } from '@/lib/csv'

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

  const sql = auth.ctx.sql
  const actorUserId = auth.ctx.user.id

  const sourceRows = await sql<{ id: string }[]>`
    INSERT INTO source_registry (source_key, name, source_type, base_url, license, last_verified_at)
    VALUES (
      'dair_prompt_engineering_guide',
      'DAIR Prompt Engineering Guide',
      'research_repo',
      'https://github.com/dair-ai/Prompt-Engineering-Guide',
      'MIT',
      NOW()
    )
    ON CONFLICT (source_key)
    DO UPDATE SET
      name = EXCLUDED.name,
      source_type = EXCLUDED.source_type,
      base_url = EXCLUDED.base_url,
      license = EXCLUDED.license,
      last_verified_at = NOW(),
      updated_at = NOW()
    RETURNING id
  `

  if (!sourceRows[0]?.id) {
    return NextResponse.json({ error: 'Cannot upsert source registry' }, { status: 500 })
  }

  const sourceId = sourceRows[0].id

  const ingestRunRows = await sql<{ id: string }[]>`
    INSERT INTO content_ingest_runs (source_key, status, created_by)
    VALUES ('dair_prompt_engineering_guide', 'running', ${actorUserId})
    RETURNING id
  `
  const ingestRunId = ingestRunRows[0]?.id || null

  try {
    const response = await fetch(GUIDE_RAW_URL, { cache: 'no-store' })
    if (!response.ok) throw new Error(`Failed to fetch guide (${response.status})`)

    const markdown = await response.text()
    const sections = extractSections(markdown)

    const existing = await sql<{ node_key: string }[]>`
      SELECT node_key
      FROM guide_knowledge_nodes
      WHERE source_id = ${sourceId}
    `

    const existingNodeKeys = new Set(existing.map(item => item.node_key))
    let insertedCount = 0
    let updatedCount = 0

    for (const section of sections) {
      if (existingNodeKeys.has(section.nodeKey)) {
        await sql`
          UPDATE guide_knowledge_nodes
          SET
            title = ${section.title},
            category = ${section.category},
            content_md = ${section.content},
            provider_tags = ${['openai', 'anthropic', 'google', 'meta']},
            moderation_status = 'safe',
            source_url = ${GUIDE_RAW_URL},
            license = 'MIT',
            last_verified_at = NOW(),
            updated_at = NOW()
          WHERE node_key = ${section.nodeKey}
        `
        updatedCount += 1
      } else {
        await sql`
          INSERT INTO guide_knowledge_nodes (
            source_id,
            node_key,
            title,
            category,
            content_md,
            provider_tags,
            moderation_status,
            source_url,
            license,
            last_verified_at
          )
          VALUES (
            ${sourceId},
            ${section.nodeKey},
            ${section.title},
            ${section.category},
            ${section.content},
            ${['openai', 'anthropic', 'google', 'meta']},
            'safe',
            ${GUIDE_RAW_URL},
            'MIT',
            NOW()
          )
        `
        insertedCount += 1
      }
    }

    if (ingestRunId) {
      await sql`
        UPDATE content_ingest_runs
        SET
          status = 'success',
          inserted_count = ${insertedCount},
          updated_count = ${updatedCount},
          skipped_count = 0,
          error_count = 0,
          notes = ${`Imported from ${GUIDE_RAW_URL}`}
        WHERE id = ${ingestRunId}
      `
    }

    await sql`
      INSERT INTO audit_events (actor_user_id, event_type, entity_type, entity_id, metadata)
      VALUES (
        ${actorUserId},
        'ingest.prompt_guide',
        'content_ingest_runs',
        ${ingestRunId},
        ${JSON.stringify({ inserted_count: insertedCount, updated_count: updatedCount })}::jsonb
      )
    `

    return NextResponse.json({ ok: true, insertedCount, updatedCount, source: 'dair_prompt_engineering_guide' })
  } catch (error) {
    if (ingestRunId) {
      await sql`
        UPDATE content_ingest_runs
        SET
          status = 'failed',
          error_count = 1,
          notes = ${error instanceof Error ? error.message : 'Unknown ingest error'}
        WHERE id = ${ingestRunId}
      `
    }

    return NextResponse.json({ error: error instanceof Error ? error.message : 'Ingest failed' }, { status: 500 })
  }
}
