-- Prompt Coach v2.1 migration for Clerk + Neon deployments
-- NOTE: For brand-new environments, run `neon-schema.sql` instead.

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -------------------------------------------------
-- Helper: convert UUID columns to TEXT when needed
-- -------------------------------------------------
CREATE OR REPLACE FUNCTION pc_convert_column_to_text(p_table TEXT, p_column TEXT)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  type_name TEXT;
BEGIN
  SELECT c.data_type
    INTO type_name
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = p_table
    AND c.column_name = p_column;

  IF type_name = 'uuid' THEN
    EXECUTE format(
      'ALTER TABLE %I ALTER COLUMN %I TYPE TEXT USING %I::text',
      p_table,
      p_column,
      p_column
    );
  END IF;
END;
$$;

-- -------------------------------------------------
-- Core identity/workspace tables
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  email TEXT,
  full_name TEXT,
  locale TEXT NOT NULL DEFAULT 'th' CHECK (locale IN ('th', 'en')),
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('personal', 'team')),
  name TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id UUID NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, user_id)
);

SELECT pc_convert_column_to_text('workspaces', 'owner_user_id');
SELECT pc_convert_column_to_text('workspace_members', 'user_id');
SELECT pc_convert_column_to_text('workspace_members', 'created_by');

-- -------------------------------------------------
-- Evolve saved_prompts to Clerk ownership model
-- -------------------------------------------------
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS owner_user_id TEXT;
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS workspace_id UUID;
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'workspace', 'unlisted_link'));
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS created_by TEXT;
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS updated_by TEXT;
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS analysis JSONB DEFAULT '{}';

SELECT pc_convert_column_to_text('saved_prompts', 'owner_user_id');
SELECT pc_convert_column_to_text('saved_prompts', 'created_by');
SELECT pc_convert_column_to_text('saved_prompts', 'updated_by');

-- -------------------------------------------------
-- Legacy helper table for localStorage user IDs
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS legacy_user_mappings (
  legacy_user_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -------------------------------------------------
-- Prompt permission/share tables
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS prompt_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt_id UUID NOT NULL REFERENCES saved_prompts(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('user', 'workspace')),
  subject_user_id TEXT,
  subject_workspace_id UUID,
  permission TEXT NOT NULL CHECK (permission IN ('view', 'comment', 'edit')),
  created_by TEXT NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT prompt_permissions_subject_ck CHECK (
    (subject_type = 'user' AND subject_user_id IS NOT NULL AND subject_workspace_id IS NULL) OR
    (subject_type = 'workspace' AND subject_workspace_id IS NOT NULL AND subject_user_id IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS prompt_share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt_id UUID NOT NULL REFERENCES saved_prompts(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  permission TEXT NOT NULL CHECK (permission IN ('view', 'comment', 'edit')),
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -------------------------------------------------
-- Research + provider contract tables
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS source_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('official_docs', 'research_repo', 'community_repo')),
  base_url TEXT NOT NULL,
  license TEXT,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS prompt_library_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES source_registry(id) ON DELETE CASCADE,
  external_id TEXT,
  title TEXT,
  prompt_text TEXT NOT NULL,
  for_devs BOOLEAN DEFAULT FALSE,
  type TEXT,
  contributor TEXT,
  language TEXT DEFAULT 'en',
  tags TEXT[] DEFAULT '{}',
  moderation_status TEXT NOT NULL DEFAULT 'review' CHECK (moderation_status IN ('safe', 'review', 'blocked')),
  checksum TEXT NOT NULL UNIQUE,
  source_url TEXT NOT NULL,
  license TEXT,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guide_knowledge_nodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES source_registry(id) ON DELETE CASCADE,
  node_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT,
  content_md TEXT NOT NULL,
  provider_tags TEXT[] DEFAULT '{}',
  moderation_status TEXT NOT NULL DEFAULT 'safe' CHECK (moderation_status IN ('safe', 'review', 'blocked')),
  source_url TEXT NOT NULL,
  license TEXT,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS provider_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN ('openai', 'anthropic', 'google', 'meta')),
  rule_key TEXT NOT NULL,
  rule_value TEXT NOT NULL,
  source_url TEXT NOT NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, rule_key)
);

CREATE TABLE IF NOT EXISTS content_ingest_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  inserted_count INTEGER DEFAULT 0,
  updated_count INTEGER DEFAULT 0,
  skipped_count INTEGER DEFAULT 0,
  error_count INTEGER DEFAULT 0,
  notes TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -------------------------------------------------
-- Audit table
-- -------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id TEXT,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -------------------------------------------------
-- Indexes for access and sharing
-- -------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON workspace_members(user_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_prompts_workspace ON saved_prompts(workspace_id);
CREATE INDEX IF NOT EXISTS idx_prompts_owner ON saved_prompts(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_prompts_visibility ON saved_prompts(visibility);
CREATE INDEX IF NOT EXISTS idx_prompts_not_deleted ON saved_prompts(created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_prompt_permissions_prompt ON prompt_permissions(prompt_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_permissions_active_user
  ON prompt_permissions(prompt_id, subject_user_id)
  WHERE subject_type = 'user' AND subject_user_id IS NOT NULL AND revoked_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_permissions_active_workspace
  ON prompt_permissions(prompt_id, subject_workspace_id)
  WHERE subject_type = 'workspace' AND subject_workspace_id IS NOT NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_prompt_share_links_prompt ON prompt_share_links(prompt_id);
CREATE INDEX IF NOT EXISTS idx_prompt_share_links_token ON prompt_share_links(token);
CREATE INDEX IF NOT EXISTS idx_prompt_library_moderation ON prompt_library_items(moderation_status);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events(actor_user_id, created_at DESC);

-- -------------------------------------------------
-- Clean helper
-- -------------------------------------------------
DROP FUNCTION IF EXISTS pc_convert_column_to_text(TEXT, TEXT);

COMMIT;
