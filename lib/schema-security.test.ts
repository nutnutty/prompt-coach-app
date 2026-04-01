import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'

function readProjectFile(relativePath: string): string {
  const absolutePath = path.join(process.cwd(), relativePath)
  return fs.readFileSync(absolutePath, 'utf8')
}

describe('schema security regression', () => {
  const baseSchema = readProjectFile('supabase-schema.sql')
  const migration = readProjectFile('docs/migrations/2026-04-01-v2_1-auth-rbac-sharing.sql')
  const combined = `${baseSchema}\n${migration}`

  it('does not contain permissive FOR ALL USING (true) policies', () => {
    expect(combined).not.toMatch(/FOR\s+ALL\s+USING\s*\(\s*true\s*\)/i)
  })

  it('enables RLS on critical tables', () => {
    const criticalTables = [
      'profiles',
      'workspaces',
      'workspace_members',
      'saved_prompts',
      'prompt_permissions',
      'prompt_share_links',
      'audit_events',
      'legacy_user_mappings',
    ]

    for (const table of criticalTables) {
      expect(baseSchema).toMatch(new RegExp(`ALTER TABLE\\s+${table}\\s+ENABLE ROW LEVEL SECURITY`, 'i'))
    }
  })

  it('has strict prompt access policies and helper functions', () => {
    expect(baseSchema).toContain('CREATE OR REPLACE FUNCTION can_user_edit_prompt')
    expect(baseSchema).toContain('CREATE POLICY prompts_select_accessible')
    expect(baseSchema).toContain('CREATE POLICY prompt_permissions_insert_editors')
    expect(baseSchema).toContain('CREATE POLICY prompt_share_links_insert_editors')
  })

  it('tracks ownership with auth users UUIDs', () => {
    expect(baseSchema).toMatch(/owner_user_id UUID NOT NULL REFERENCES auth\.users\(id\)/)
    expect(baseSchema).toMatch(/workspace_id UUID NOT NULL REFERENCES workspaces\(id\)/)
  })
})
