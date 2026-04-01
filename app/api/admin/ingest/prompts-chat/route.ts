import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-api'
import { checksumOf, parseCsv, toObjects } from '@/lib/csv'
import { createServiceRoleClient } from '@/lib/supabase'

const PROMPTS_CHAT_RAW_URL = 'https://raw.githubusercontent.com/f/prompts.chat/main/prompts.csv'

function parseBool(value: string): boolean {
  return ['1', 'true', 'yes', 'y'].includes((value || '').toLowerCase())
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  const admin = createServiceRoleClient()
  const actorUserId = auth.ctx.user.id

  const sourceResult = await admin
    .from('source_registry')
    .upsert({
      source_key: 'prompts_chat',
      name: 'prompts.chat',
      source_type: 'community_repo',
      base_url: 'https://github.com/f/prompts.chat',
      license: 'CC0-1.0',
      last_verified_at: new Date().toISOString(),
    })
    .select('id')
    .single()

  if (sourceResult.error || !sourceResult.data) {
    return NextResponse.json({ error: sourceResult.error?.message || 'Cannot upsert source registry' }, { status: 500 })
  }

  const ingestRun = await admin
    .from('content_ingest_runs')
    .insert({
      source_key: 'prompts_chat',
      status: 'running',
      created_by: actorUserId,
    })
    .select('id')
    .single()

  const ingestRunId = ingestRun.data?.id || null

  try {
    const response = await fetch(PROMPTS_CHAT_RAW_URL, { cache: 'no-store' })
    if (!response.ok) {
      throw new Error(`Failed to fetch prompts.csv (${response.status})`)
    }

    const csvText = await response.text()
    const rows = parseCsv(csvText)
    const records = toObjects(rows)

    const existing = await admin
      .from('prompt_library_items')
      .select('id, checksum')
      .eq('source_id', sourceResult.data.id)

    const existingChecksums = new Set((existing.data || []).map(row => row.checksum))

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
      const payload = {
        source_id: sourceResult.data.id,
        external_id: act || null,
        title: act || null,
        prompt_text: promptText,
        for_devs: forDevs,
        type,
        contributor,
        language: 'en',
        tags: type ? [type] : [],
        moderation_status: 'review',
        checksum: digest,
        source_url: PROMPTS_CHAT_RAW_URL,
        license: 'CC0-1.0',
        last_verified_at: new Date().toISOString(),
      }

      if (existingChecksums.has(digest)) {
        const { error } = await admin.from('prompt_library_items').update(payload).eq('checksum', digest)
        if (error) throw error
        updatedCount += 1
      } else {
        const { error } = await admin.from('prompt_library_items').insert(payload)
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
          skipped_count: skippedCount,
          error_count: 0,
          notes: `Imported from ${PROMPTS_CHAT_RAW_URL}`,
        })
        .eq('id', ingestRunId)
    }

    await admin.from('audit_events').insert({
      actor_user_id: actorUserId,
      event_type: 'ingest.prompts_chat',
      entity_type: 'content_ingest_runs',
      entity_id: ingestRunId,
      metadata: {
        inserted_count: insertedCount,
        updated_count: updatedCount,
        skipped_count: skippedCount,
      },
    })

    return NextResponse.json({
      ok: true,
      source: 'prompts_chat',
      insertedCount,
      updatedCount,
      skippedCount,
    })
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
