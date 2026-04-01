import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-api'
import { createServiceRoleClient } from '@/lib/supabase'
import { OFFICIAL_PROVIDER_SOURCES, PROVIDER_RULE_SEEDS } from '@/lib/provider-contract'

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return auth.response

  const admin = createServiceRoleClient()
  const actorUserId = auth.ctx.user.id

  const ingestRun = await admin
    .from('content_ingest_runs')
    .insert({
      source_key: 'provider_rules',
      status: 'running',
      created_by: actorUserId,
    })
    .select('id')
    .single()

  const ingestRunId = ingestRun.data?.id || null

  try {
    const sourceUpserts = [
      {
        source_key: 'openai_docs',
        name: 'OpenAI Official Docs',
        source_type: 'official_docs' as const,
        base_url: OFFICIAL_PROVIDER_SOURCES.openai[0],
        license: 'OpenAI Terms',
      },
      {
        source_key: 'anthropic_docs',
        name: 'Anthropic Official Docs',
        source_type: 'official_docs' as const,
        base_url: OFFICIAL_PROVIDER_SOURCES.anthropic[0],
        license: 'Anthropic Terms',
      },
      {
        source_key: 'google_gemini_docs',
        name: 'Google Gemini Docs',
        source_type: 'official_docs' as const,
        base_url: OFFICIAL_PROVIDER_SOURCES.google[0],
        license: 'Google Terms',
      },
      {
        source_key: 'meta_llama_docs',
        name: 'Meta Llama Docs',
        source_type: 'official_docs' as const,
        base_url: OFFICIAL_PROVIDER_SOURCES.meta[0],
        license: 'Llama License',
      },
    ]

    for (const source of sourceUpserts) {
      const { error } = await admin.from('source_registry').upsert({
        ...source,
        last_verified_at: new Date().toISOString(),
      })
      if (error) throw error
    }

    let updatedCount = 0
    for (const seed of PROVIDER_RULE_SEEDS) {
      const { error } = await admin.from('provider_rules').upsert({
        provider: seed.provider,
        rule_key: seed.rule_key,
        rule_value: seed.rule_value,
        source_url: seed.source_url,
        verified_at: new Date().toISOString(),
      })
      if (error) throw error
      updatedCount += 1
    }

    if (ingestRunId) {
      await admin
        .from('content_ingest_runs')
        .update({
          status: 'success',
          inserted_count: 0,
          updated_count: updatedCount,
          skipped_count: 0,
          error_count: 0,
          notes: 'Provider rules refreshed from official source set',
        })
        .eq('id', ingestRunId)
    }

    await admin.from('audit_events').insert({
      actor_user_id: actorUserId,
      event_type: 'provider_rules.refresh',
      entity_type: 'content_ingest_runs',
      entity_id: ingestRunId,
      metadata: {
        updated_count: updatedCount,
      },
    })

    return NextResponse.json({ ok: true, updatedCount })
  } catch (error) {
    if (ingestRunId) {
      await admin
        .from('content_ingest_runs')
        .update({
          status: 'failed',
          error_count: 1,
          notes: error instanceof Error ? error.message : 'Unknown provider-rule refresh error',
        })
        .eq('id', ingestRunId)
    }

    return NextResponse.json({ error: error instanceof Error ? error.message : 'Refresh failed' }, { status: 500 })
  }
}
