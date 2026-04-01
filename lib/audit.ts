import { SupabaseClient } from '@supabase/supabase-js'

const REDACT_KEYS = new Set(['original_prompt', 'improved_prompt', 'prompt_text', 'content', 'raw'])

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact)
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {}
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (REDACT_KEYS.has(k.toLowerCase())) {
        output[k] = '[REDACTED]'
      } else {
        output[k] = redact(v)
      }
    })
    return output
  }
  return value
}

export async function writeAuditEvent(
  client: SupabaseClient,
  input: {
    actorUserId: string
    eventType: string
    entityType: string
    entityId?: string | null
    metadata?: Record<string, unknown>
  }
): Promise<void> {
  const payload = {
    actor_user_id: input.actorUserId,
    event_type: input.eventType,
    entity_type: input.entityType,
    entity_id: input.entityId || null,
    metadata: redact(input.metadata || {}),
  }

  await client.from('audit_events').insert(payload)
}
