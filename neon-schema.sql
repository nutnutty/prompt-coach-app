-- =============================================
-- Prompt Coach v2.1 - Clerk + Neon schema
-- Fresh setup for production deployment
-- =============================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================
-- Profiles
-- =============================================
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  email TEXT,
  full_name TEXT,
  locale TEXT NOT NULL DEFAULT 'th' CHECK (locale IN ('th', 'en')),
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================
-- Workspaces and membership
-- =============================================
CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('personal', 'team')),
  name TEXT NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  created_by TEXT REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON workspace_members(user_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces(owner_user_id);

-- =============================================
-- Prompt content and sharing
-- =============================================
CREATE TABLE IF NOT EXISTS saved_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Legacy owner field kept for migration window
  user_id TEXT,

  owner_user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,

  title TEXT NOT NULL,
  original_prompt TEXT NOT NULL,
  improved_prompt TEXT,
  prep_score INTEGER DEFAULT 0 CHECK (prep_score >= 0 AND prep_score <= 100),

  model TEXT DEFAULT 'anthropic:sonnet',
  input_tokens INTEGER DEFAULT 0,
  output_tokens INTEGER DEFAULT 0,
  estimated_cost DECIMAL(12, 6) DEFAULT 0,

  analysis JSONB DEFAULT '{}',
  warnings TEXT[] DEFAULT '{}',
  suggestions TEXT[] DEFAULT '{}',

  tags TEXT[] DEFAULT '{}',
  category TEXT DEFAULT 'general',
  is_favorite BOOLEAN DEFAULT FALSE,
  is_template BOOLEAN DEFAULT FALSE,

  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'workspace', 'unlisted_link')),
  deleted_at TIMESTAMPTZ,

  created_by TEXT REFERENCES profiles(id),
  updated_by TEXT REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prompts_workspace ON saved_prompts(workspace_id);
CREATE INDEX IF NOT EXISTS idx_prompts_owner ON saved_prompts(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_prompts_visibility ON saved_prompts(visibility);
CREATE INDEX IF NOT EXISTS idx_prompts_not_deleted ON saved_prompts(created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_prompts_tags ON saved_prompts USING GIN(tags);

CREATE TABLE IF NOT EXISTS prompt_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt_id UUID NOT NULL REFERENCES saved_prompts(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('user', 'workspace')),
  subject_user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
  subject_workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK (permission IN ('view', 'comment', 'edit')),
  created_by TEXT NOT NULL REFERENCES profiles(id),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT prompt_permissions_subject_ck CHECK (
    (subject_type = 'user' AND subject_user_id IS NOT NULL AND subject_workspace_id IS NULL) OR
    (subject_type = 'workspace' AND subject_workspace_id IS NOT NULL AND subject_user_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_prompt_permissions_prompt ON prompt_permissions(prompt_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_permissions_active_user
  ON prompt_permissions(prompt_id, subject_user_id)
  WHERE subject_type = 'user' AND subject_user_id IS NOT NULL AND revoked_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_permissions_active_workspace
  ON prompt_permissions(prompt_id, subject_workspace_id)
  WHERE subject_type = 'workspace' AND subject_workspace_id IS NOT NULL AND revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS prompt_share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt_id UUID NOT NULL REFERENCES saved_prompts(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  permission TEXT NOT NULL CHECK (permission IN ('view', 'comment', 'edit')),
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by TEXT NOT NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prompt_share_links_prompt ON prompt_share_links(prompt_id);
CREATE INDEX IF NOT EXISTS idx_prompt_share_links_token ON prompt_share_links(token);

-- =============================================
-- Templates, stats, history
-- =============================================
CREATE TABLE IF NOT EXISTS prompt_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  template TEXT NOT NULL,
  variables TEXT[] DEFAULT '{}',
  category TEXT DEFAULT 'general',
  usage_count INTEGER DEFAULT 0,
  is_public BOOLEAN DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_templates_owner ON prompt_templates(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_templates_workspace ON prompt_templates(workspace_id);

CREATE TABLE IF NOT EXISTS user_stats (
  owner_user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  total_sessions INTEGER DEFAULT 0,
  total_prompts INTEGER DEFAULT 0,
  avg_iterations DECIMAL(6, 2) DEFAULT 0,
  avg_prep_score DECIMAL(6, 2) DEFAULT 0,
  total_tokens_saved INTEGER DEFAULT 0,
  total_cost_saved DECIMAL(12, 6) DEFAULT 0,
  streak_days INTEGER DEFAULT 0,
  last_active_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS improvement_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt_id UUID NOT NULL REFERENCES saved_prompts(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  version INTEGER DEFAULT 1,
  prompt_text TEXT NOT NULL,
  prep_score INTEGER DEFAULT 0,
  improvement_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_improvements_prompt_id ON improvement_history(prompt_id);
CREATE INDEX IF NOT EXISTS idx_improvements_owner ON improvement_history(owner_user_id);

-- =============================================
-- Research and provider contract layer
-- =============================================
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

CREATE INDEX IF NOT EXISTS idx_prompt_library_moderation ON prompt_library_items(moderation_status);
CREATE INDEX IF NOT EXISTS idx_prompt_library_source ON prompt_library_items(source_id);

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

CREATE INDEX IF NOT EXISTS idx_guide_nodes_moderation ON guide_knowledge_nodes(moderation_status);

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
  created_by TEXT REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================
-- Audit and migration support
-- =============================================
CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id TEXT REFERENCES profiles(id),
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_events(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS legacy_user_mappings (
  legacy_user_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================
-- Sessions (legacy-compatible)
-- =============================================
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  owner_user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_name TEXT NOT NULL,
  iterations INTEGER NOT NULL CHECK (iterations >= 1 AND iterations <= 10),
  checklist_score INTEGER NOT NULL CHECK (checklist_score >= 0 AND checklist_score <= 4),
  checklist_details JSONB DEFAULT '{}',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_owner ON sessions(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_workspace_created ON sessions(workspace_id, created_at DESC);

-- =============================================
-- Triggers
-- =============================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_profiles_updated_at ON profiles;
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_workspaces_updated_at ON workspaces;
CREATE TRIGGER update_workspaces_updated_at BEFORE UPDATE ON workspaces FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_saved_prompts_updated_at ON saved_prompts;
CREATE TRIGGER update_saved_prompts_updated_at BEFORE UPDATE ON saved_prompts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_prompt_templates_updated_at ON prompt_templates;
CREATE TRIGGER update_prompt_templates_updated_at BEFORE UPDATE ON prompt_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_stats_updated_at ON user_stats;
CREATE TRIGGER update_user_stats_updated_at BEFORE UPDATE ON user_stats FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_source_registry_updated_at ON source_registry;
CREATE TRIGGER update_source_registry_updated_at BEFORE UPDATE ON source_registry FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_prompt_library_items_updated_at ON prompt_library_items;
CREATE TRIGGER update_prompt_library_items_updated_at BEFORE UPDATE ON prompt_library_items FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_guide_knowledge_nodes_updated_at ON guide_knowledge_nodes;
CREATE TRIGGER update_guide_knowledge_nodes_updated_at BEFORE UPDATE ON guide_knowledge_nodes FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_provider_rules_updated_at ON provider_rules;
CREATE TRIGGER update_provider_rules_updated_at BEFORE UPDATE ON provider_rules FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =============================================
-- Baseline source registry rows
-- =============================================
INSERT INTO source_registry (source_key, name, source_type, base_url, license, last_verified_at)
VALUES
  ('dair_prompt_engineering_guide', 'DAIR Prompt Engineering Guide', 'research_repo', 'https://github.com/dair-ai/Prompt-Engineering-Guide', 'MIT', NOW()),
  ('prompts_chat', 'prompts.chat', 'community_repo', 'https://github.com/f/prompts.chat', 'CC0-1.0', NOW()),
  ('openai_docs', 'OpenAI Official Docs', 'official_docs', 'https://developers.openai.com', 'OpenAI Terms', NOW()),
  ('anthropic_docs', 'Anthropic Official Docs', 'official_docs', 'https://docs.anthropic.com', 'Anthropic Terms', NOW()),
  ('google_gemini_docs', 'Google Gemini Docs', 'official_docs', 'https://ai.google.dev', 'Google Terms', NOW()),
  ('meta_llama_docs', 'Meta Llama Docs', 'official_docs', 'https://github.com/meta-llama/llama-models', 'Llama License', NOW())
ON CONFLICT (source_key) DO UPDATE
SET
  name = EXCLUDED.name,
  source_type = EXCLUDED.source_type,
  base_url = EXCLUDED.base_url,
  license = EXCLUDED.license,
  last_verified_at = EXCLUDED.last_verified_at,
  updated_at = NOW();
