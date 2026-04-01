import { SqlClient } from '@/lib/neon'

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
  sql: SqlClient,
  input: {
    actorUserId: string
    eventType: string
    entityType: string
    entityId?: string | null
    metadata?: Record<string, unknown>
  }
): Promise<void> {
  const metadata = redact(input.metadata || {})
  await sql`
    INSERT INTO audit_events (actor_user_id, event_type, entity_type, entity_id, metadata)
    VALUES (
      ${input.actorUserId},
      ${input.eventType},
      ${input.entityType},
      ${input.entityId || null},
      ${JSON.stringify(metadata)}::jsonb
    )
  `
}
