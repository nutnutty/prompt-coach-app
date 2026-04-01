import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-api'
import { OFFICIAL_PROVIDER_SOURCES, PROVIDER_RULE_SEEDS } from '@/lib/provider-contract'

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  const sql = auth.ctx.sql
  const actorUserId = auth.ctx.user.id

  const ingestRunRows = await sql<{ id: string }[]>`
    INSERT INTO content_ingest_runs (source_key, status, created_by)
    VALUES ('provider_rules', 'running', ${actorUserId})
    RETURNING id
  `
  const ingestRunId = ingestRunRows[0]?.id || null

  try {
    const sourceUpserts = [
      {
        source_key: 'openai_docs',
        name: 'OpenAI Official Docs',
        source_type: 'official_docs',
        base_url: OFFICIAL_PROVIDER_SOURCES.openai[0],
        license: 'OpenAI Terms',
      },
      {
        source_key: 'anthropic_docs',
        name: 'Anthropic Official Docs',
        source_type: 'official_docs',
        base_url: OFFICIAL_PROVIDER_SOURCES.anthropic[0],
        license: 'Anthropic Terms',
      },
      {
        source_key: 'google_gemini_docs',
        name: 'Google Gemini Docs',
        source_type: 'official_docs',
        base_url: OFFICIAL_PROVIDER_SOURCES.google[0],
        license: 'Google Terms',
      },
      {
        source_key: 'meta_llama_docs',
        name: 'Meta Llama Docs',
        source_type: 'official_docs',
        base_url: OFFICIAL_PROVIDER_SOURCES.meta[0],
        license: 'Llama License',
      },
    ] as const

    for (const source of sourceUpserts) {
      await sql`
        INSERT INTO source_registry (source_key, name, source_type, base_url, license, last_verified_at)
        VALUES (
          ${source.source_key},
          ${source.name},
          ${source.source_type},
          ${source.base_url},
          ${source.license},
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
      `
    }

    let updatedCount = 0
    for (const seed of PROVIDER_RULE_SEEDS) {
      await sql`
        INSERT INTO provider_rules (provider, rule_key, rule_value, source_url, verified_at)
        VALUES (
          ${seed.provider},
          ${seed.rule_key},
          ${seed.rule_value},
          ${seed.source_url},
          NOW()
        )
        ON CONFLICT (provider, rule_key)
        DO UPDATE SET
          rule_value = EXCLUDED.rule_value,
          source_url = EXCLUDED.source_url,
          verified_at = NOW(),
          updated_at = NOW()
      `
      updatedCount += 1
    }

    if (ingestRunId) {
      await sql`
        UPDATE content_ingest_runs
        SET
          status = 'success',
          inserted_count = 0,
          updated_count = ${updatedCount},
          skipped_count = 0,
          error_count = 0,
          notes = 'Provider rules refreshed from official source set'
        WHERE id = ${ingestRunId}
      `
    }

    await sql`
      INSERT INTO audit_events (actor_user_id, event_type, entity_type, entity_id, metadata)
      VALUES (
        ${actorUserId},
        'provider_rules.refresh',
        'content_ingest_runs',
        ${ingestRunId},
        ${JSON.stringify({ updated_count: updatedCount })}::jsonb
      )
    `

    return NextResponse.json({ ok: true, updatedCount })
  } catch (error) {
    if (ingestRunId) {
      await sql`
        UPDATE content_ingest_runs
        SET
          status = 'failed',
          error_count = 1,
          notes = ${error instanceof Error ? error.message : 'Unknown provider-rule refresh error'}
        WHERE id = ${ingestRunId}
      `
    }

    return NextResponse.json({ error: error instanceof Error ? error.message : 'Refresh failed' }, { status: 500 })
  }
}
