import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-api'
import { checksumOf, parseCsv, toObjects } from '@/lib/csv'

const PROMPTS_CHAT_RAW_URL = 'https://raw.githubusercontent.com/f/prompts.chat/main/prompts.csv'

function parseBool(value: string): boolean {
  return ['1', 'true', 'yes', 'y'].includes((value || '').toLowerCase())
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  const sql = auth.ctx.sql
  const actorUserId = auth.ctx.user.id

  const sourceRows = await sql<{ id: string }[]>`
    INSERT INTO source_registry (source_key, name, source_type, base_url, license, last_verified_at)
    VALUES (
      'prompts_chat',
      'prompts.chat',
      'community_repo',
      'https://github.com/f/prompts.chat',
      'CC0-1.0',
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
    VALUES ('prompts_chat', 'running', ${actorUserId})
    RETURNING id
  `
  const ingestRunId = ingestRunRows[0]?.id || null

  try {
    const response = await fetch(PROMPTS_CHAT_RAW_URL, { cache: 'no-store' })
    if (!response.ok) {
      throw new Error(`Failed to fetch prompts.csv (${response.status})`)
    }

    const csvText = await response.text()
    const rows = parseCsv(csvText)
    const records = toObjects(rows)

    const existing = await sql<{ checksum: string }[]>`
      SELECT checksum
      FROM prompt_library_items
      WHERE source_id = ${sourceId}
    `

    const existingChecksums = new Set(existing.map(row => row.checksum))

    let insertedCount = 0
    let updatedCount = 0
    let skippedCount = 0

    for (const item of records) {
      const act = item.act || item.role || ''
      const promptText = item.prompt || ''
      const forDevs = parseBool(item.for_devs || '')
      const type = item.type || 'general'
      const contributor = item.contributor || null

      if (!promptText.trim()) {
        skippedCount += 1
        continue
      }

      const digest = checksumOf([act, promptText, String(forDevs), type, contributor || ''].join('|'))

      if (existingChecksums.has(digest)) {
        await sql`
          UPDATE prompt_library_items
          SET
            external_id = ${act || null},
            title = ${act || null},
            prompt_text = ${promptText},
            for_devs = ${forDevs},
            type = ${type},
            contributor = ${contributor},
            language = 'en',
            tags = ${type ? [type] : []},
            moderation_status = 'review',
            source_url = ${PROMPTS_CHAT_RAW_URL},
            license = 'CC0-1.0',
            last_verified_at = NOW(),
            updated_at = NOW()
          WHERE checksum = ${digest}
        `
        updatedCount += 1
      } else {
        await sql`
          INSERT INTO prompt_library_items (
            source_id,
            external_id,
            title,
            prompt_text,
            for_devs,
            type,
            contributor,
            language,
            tags,
            moderation_status,
            checksum,
            source_url,
            license,
            last_verified_at
          )
          VALUES (
            ${sourceId},
            ${act || null},
            ${act || null},
            ${promptText},
            ${forDevs},
            ${type},
            ${contributor},
            'en',
            ${type ? [type] : []},
            'review',
            ${digest},
            ${PROMPTS_CHAT_RAW_URL},
            'CC0-1.0',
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
          skipped_count = ${skippedCount},
          error_count = 0,
          notes = ${`Imported from ${PROMPTS_CHAT_RAW_URL}`}
        WHERE id = ${ingestRunId}
      `
    }

    await sql`
      INSERT INTO audit_events (actor_user_id, event_type, entity_type, entity_id, metadata)
      VALUES (
        ${actorUserId},
        'ingest.prompts_chat',
        'content_ingest_runs',
        ${ingestRunId},
        ${JSON.stringify({
          inserted_count: insertedCount,
          updated_count: updatedCount,
          skipped_count: skippedCount,
        })}::jsonb
      )
    `

    return NextResponse.json({
      ok: true,
      source: 'prompts_chat',
      insertedCount,
      updatedCount,
      skippedCount,
    })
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
