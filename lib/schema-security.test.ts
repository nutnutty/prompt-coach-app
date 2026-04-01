import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'

function readProjectFile(relativePath: string): string {
  const absolutePath = path.join(process.cwd(), relativePath)
  return fs.readFileSync(absolutePath, 'utf8')
}

describe('schema security regression', () => {
  const baseSchema = readProjectFile('neon-schema.sql')

  it('uses Clerk-compatible identity keys (text user ids, no auth.users dependency)', () => {
    expect(baseSchema).toMatch(/CREATE TABLE IF NOT EXISTS profiles\s*\(\s*id TEXT PRIMARY KEY/i)
    expect(baseSchema).not.toMatch(/auth\.users/i)
  })

  it('keeps strict sharing uniqueness and visibility constraints', () => {
    expect(baseSchema).toContain("visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'workspace', 'unlisted_link'))")
    expect(baseSchema).toContain('CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_permissions_active_user')
    expect(baseSchema).toContain('CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_permissions_active_workspace')
    expect(baseSchema).toContain('token TEXT NOT NULL UNIQUE')
  })

  it('tracks ownership with workspace + owner invariants', () => {
    expect(baseSchema).toMatch(/owner_user_id TEXT NOT NULL REFERENCES profiles\(id\)/)
    expect(baseSchema).toMatch(/workspace_id UUID NOT NULL REFERENCES workspaces\(id\)/)
    expect(baseSchema).toContain('deleted_at TIMESTAMPTZ')
  })

  it('keeps audit trail with redaction-ready metadata field', () => {
    expect(baseSchema).toContain('CREATE TABLE IF NOT EXISTS audit_events')
    expect(baseSchema).toContain("metadata JSONB NOT NULL DEFAULT '{}'")
  })
})
