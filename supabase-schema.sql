-- =============================================
-- Prompt Coach v2.1 - Secure Multi-User Schema
-- Run this in Supabase SQL Editor for fresh setups
-- =============================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================
-- Profiles
-- =============================================
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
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
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON workspace_members(user_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces(owner_user_id);

-- =============================================
-- Prompt content (legacy compatible)
-- =============================================
CREATE TABLE IF NOT EXISTS saved_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Legacy owner field (kept for compatibility window)
  user_id TEXT,

  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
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

  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),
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
  subject_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK (permission IN ('view', 'comment', 'edit')),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT prompt_permissions_subject_ck CHECK (
    (subject_type = 'user' AND subject_user_id IS NOT NULL AND subject_workspace_id IS NULL) OR
    (subject_type = 'workspace' AND subject_workspace_id IS NOT NULL AND subject_user_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_permissions_unique_active
  ON prompt_permissions(prompt_id, subject_type, COALESCE(subject_user_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(subject_workspace_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS prompt_share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt_id UUID NOT NULL REFERENCES saved_prompts(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  permission TEXT NOT NULL CHECK (permission IN ('view', 'comment', 'edit')),
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prompt_share_links_prompt ON prompt_share_links(prompt_id);
CREATE INDEX IF NOT EXISTS idx_prompt_share_links_token ON prompt_share_links(token);

-- =============================================
-- Templates, stats, and history
-- =============================================
CREATE TABLE IF NOT EXISTS prompt_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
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
  owner_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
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
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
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
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================
-- Audit and migration support
-- =============================================
CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id),
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_events(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS legacy_user_mappings (
  legacy_user_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================
-- Sessions (kept and secured)
-- =============================================
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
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
-- Functions and triggers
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

CREATE OR REPLACE FUNCTION is_admin_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_admin = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION is_workspace_member(wid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM workspace_members wm
    WHERE wm.workspace_id = wid AND wm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION workspace_role(wid UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT wm.role
  FROM workspace_members wm
  WHERE wm.workspace_id = wid AND wm.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION is_workspace_editor(wid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM workspace_members wm
    WHERE wm.workspace_id = wid
      AND wm.user_id = auth.uid()
      AND wm.role IN ('owner', 'admin', 'editor')
  );
$$;

CREATE OR REPLACE FUNCTION can_user_edit_prompt(pid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM saved_prompts sp
    WHERE sp.id = pid
      AND sp.deleted_at IS NULL
      AND (
        sp.owner_user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM prompt_permissions pp
          WHERE pp.prompt_id = sp.id
            AND pp.revoked_at IS NULL
            AND pp.permission = 'edit'
            AND (
              (pp.subject_type = 'user' AND pp.subject_user_id = auth.uid())
              OR (
                pp.subject_type = 'workspace'
                AND EXISTS (
                  SELECT 1 FROM workspace_members wm
                  WHERE wm.workspace_id = pp.subject_workspace_id
                    AND wm.user_id = auth.uid()
                )
              )
            )
        )
      )
  );
$$;

-- =============================================
-- Row Level Security (strict by default)
-- =============================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_prompts ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE improvement_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE source_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_library_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE guide_knowledge_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE provider_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_ingest_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE legacy_user_mappings ENABLE ROW LEVEL SECURITY;

-- Drop legacy permissive policies if they exist
DROP POLICY IF EXISTS "Users can manage own sessions" ON sessions;
DROP POLICY IF EXISTS "Users can manage own prompts" ON saved_prompts;
DROP POLICY IF EXISTS "Users can manage own templates" ON prompt_templates;
DROP POLICY IF EXISTS "Users can manage own stats" ON user_stats;
DROP POLICY IF EXISTS "Users can manage own improvements" ON improvement_history;

-- Profiles
CREATE POLICY profiles_select_own ON profiles
  FOR SELECT USING (id = auth.uid() OR is_admin_user());

CREATE POLICY profiles_insert_own ON profiles
  FOR INSERT WITH CHECK (id = auth.uid());

CREATE POLICY profiles_update_own ON profiles
  FOR UPDATE USING (id = auth.uid() OR is_admin_user())
  WITH CHECK (id = auth.uid() OR is_admin_user());

-- Workspaces
CREATE POLICY workspaces_select_member ON workspaces
  FOR SELECT USING (is_workspace_member(id) OR owner_user_id = auth.uid() OR is_admin_user());

CREATE POLICY workspaces_insert_owner ON workspaces
  FOR INSERT WITH CHECK (owner_user_id = auth.uid() OR is_admin_user());

CREATE POLICY workspaces_update_owner_admin ON workspaces
  FOR UPDATE USING (
    owner_user_id = auth.uid()
    OR workspace_role(id) IN ('owner', 'admin')
    OR is_admin_user()
  )
  WITH CHECK (
    owner_user_id = auth.uid()
    OR workspace_role(id) IN ('owner', 'admin')
    OR is_admin_user()
  );

CREATE POLICY workspaces_delete_owner_admin ON workspaces
  FOR DELETE USING (
    owner_user_id = auth.uid()
    OR workspace_role(id) IN ('owner', 'admin')
    OR is_admin_user()
  );

-- Workspace members
CREATE POLICY workspace_members_select_visible ON workspace_members
  FOR SELECT USING (is_workspace_member(workspace_id) OR is_admin_user());

CREATE POLICY workspace_members_insert_owner_admin ON workspace_members
  FOR INSERT WITH CHECK (
    workspace_role(workspace_id) IN ('owner', 'admin')
    OR is_admin_user()
  );

CREATE POLICY workspace_members_update_owner_admin ON workspace_members
  FOR UPDATE USING (
    workspace_role(workspace_id) IN ('owner', 'admin')
    OR is_admin_user()
  )
  WITH CHECK (
    workspace_role(workspace_id) IN ('owner', 'admin')
    OR is_admin_user()
  );

CREATE POLICY workspace_members_delete_owner_admin ON workspace_members
  FOR DELETE USING (
    workspace_role(workspace_id) IN ('owner', 'admin')
    OR is_admin_user()
  );

-- Sessions
CREATE POLICY sessions_select_owner_or_workspace ON sessions
  FOR SELECT USING (
    owner_user_id = auth.uid()
    OR is_workspace_member(workspace_id)
    OR is_admin_user()
  );

CREATE POLICY sessions_insert_editor ON sessions
  FOR INSERT WITH CHECK (
    owner_user_id = auth.uid()
    AND is_workspace_editor(workspace_id)
  );

CREATE POLICY sessions_update_owner_or_editor ON sessions
  FOR UPDATE USING (
    owner_user_id = auth.uid()
    OR is_workspace_editor(workspace_id)
    OR is_admin_user()
  )
  WITH CHECK (
    owner_user_id = auth.uid()
    OR is_workspace_editor(workspace_id)
    OR is_admin_user()
  );

CREATE POLICY sessions_delete_owner_or_admin ON sessions
  FOR DELETE USING (
    owner_user_id = auth.uid()
    OR workspace_role(workspace_id) IN ('owner', 'admin')
    OR is_admin_user()
  );

-- Saved prompts
CREATE POLICY prompts_select_accessible ON saved_prompts
  FOR SELECT USING (
    deleted_at IS NULL
    AND (
      owner_user_id = auth.uid()
      OR (visibility = 'workspace' AND is_workspace_member(workspace_id))
      OR EXISTS (
        SELECT 1 FROM prompt_permissions pp
        WHERE pp.prompt_id = id
          AND pp.revoked_at IS NULL
          AND (
            (pp.subject_type = 'user' AND pp.subject_user_id = auth.uid())
            OR (
              pp.subject_type = 'workspace'
              AND EXISTS (
                SELECT 1 FROM workspace_members wm
                WHERE wm.workspace_id = pp.subject_workspace_id
                  AND wm.user_id = auth.uid()
              )
            )
          )
      )
      OR is_admin_user()
    )
  );

CREATE POLICY prompts_insert_owner_editor ON saved_prompts
  FOR INSERT WITH CHECK (
    owner_user_id = auth.uid()
    AND is_workspace_editor(workspace_id)
  );

CREATE POLICY prompts_update_owner_or_permission ON saved_prompts
  FOR UPDATE USING (
    can_user_edit_prompt(id)
    OR is_workspace_editor(workspace_id)
    OR is_admin_user()
  )
  WITH CHECK (
    can_user_edit_prompt(id)
    OR is_workspace_editor(workspace_id)
    OR is_admin_user()
  );

CREATE POLICY prompts_delete_owner_or_permission ON saved_prompts
  FOR DELETE USING (
    can_user_edit_prompt(id)
    OR workspace_role(workspace_id) IN ('owner', 'admin')
    OR is_admin_user()
  );

-- Prompt permissions
CREATE POLICY prompt_permissions_select_accessible ON prompt_permissions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM saved_prompts sp
      WHERE sp.id = prompt_id
        AND (
          sp.owner_user_id = auth.uid()
          OR is_workspace_member(sp.workspace_id)
          OR is_admin_user()
        )
    )
    OR (subject_type = 'user' AND subject_user_id = auth.uid())
  );

CREATE POLICY prompt_permissions_insert_editors ON prompt_permissions
  FOR INSERT WITH CHECK (can_user_edit_prompt(prompt_id) OR is_admin_user());

CREATE POLICY prompt_permissions_update_editors ON prompt_permissions
  FOR UPDATE USING (can_user_edit_prompt(prompt_id) OR is_admin_user())
  WITH CHECK (can_user_edit_prompt(prompt_id) OR is_admin_user());

CREATE POLICY prompt_permissions_delete_editors ON prompt_permissions
  FOR DELETE USING (can_user_edit_prompt(prompt_id) OR is_admin_user());

-- Prompt share links
CREATE POLICY prompt_share_links_select_owner ON prompt_share_links
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM saved_prompts sp
      WHERE sp.id = prompt_id
        AND (
          sp.owner_user_id = auth.uid()
          OR is_workspace_member(sp.workspace_id)
          OR is_admin_user()
        )
    )
  );

CREATE POLICY prompt_share_links_insert_editors ON prompt_share_links
  FOR INSERT WITH CHECK (can_user_edit_prompt(prompt_id) OR is_admin_user());

CREATE POLICY prompt_share_links_update_editors ON prompt_share_links
  FOR UPDATE USING (can_user_edit_prompt(prompt_id) OR is_admin_user())
  WITH CHECK (can_user_edit_prompt(prompt_id) OR is_admin_user());

CREATE POLICY prompt_share_links_delete_editors ON prompt_share_links
  FOR DELETE USING (can_user_edit_prompt(prompt_id) OR is_admin_user());

-- Templates
CREATE POLICY prompt_templates_select_accessible ON prompt_templates
  FOR SELECT USING (
    deleted_at IS NULL
    AND (
      is_public = TRUE
      OR owner_user_id = auth.uid()
      OR (workspace_id IS NOT NULL AND is_workspace_member(workspace_id))
      OR is_admin_user()
    )
  );

CREATE POLICY prompt_templates_insert_owner ON prompt_templates
  FOR INSERT WITH CHECK (
    owner_user_id = auth.uid()
    AND (workspace_id IS NULL OR is_workspace_editor(workspace_id))
  );

CREATE POLICY prompt_templates_update_owner ON prompt_templates
  FOR UPDATE USING (
    owner_user_id = auth.uid()
    OR (workspace_id IS NOT NULL AND is_workspace_editor(workspace_id))
    OR is_admin_user()
  )
  WITH CHECK (
    owner_user_id = auth.uid()
    OR (workspace_id IS NOT NULL AND is_workspace_editor(workspace_id))
    OR is_admin_user()
  );

CREATE POLICY prompt_templates_delete_owner ON prompt_templates
  FOR DELETE USING (
    owner_user_id = auth.uid()
    OR (workspace_id IS NOT NULL AND workspace_role(workspace_id) IN ('owner', 'admin'))
    OR is_admin_user()
  );

-- User stats and improvements
CREATE POLICY user_stats_select_own ON user_stats
  FOR SELECT USING (owner_user_id = auth.uid() OR is_admin_user());

CREATE POLICY user_stats_insert_own ON user_stats
  FOR INSERT WITH CHECK (owner_user_id = auth.uid() OR is_admin_user());

CREATE POLICY user_stats_update_own ON user_stats
  FOR UPDATE USING (owner_user_id = auth.uid() OR is_admin_user())
  WITH CHECK (owner_user_id = auth.uid() OR is_admin_user());

CREATE POLICY improvements_select_accessible ON improvement_history
  FOR SELECT USING (
    owner_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM saved_prompts sp
      WHERE sp.id = prompt_id
        AND (
          sp.owner_user_id = auth.uid()
          OR is_workspace_member(sp.workspace_id)
          OR is_admin_user()
        )
    )
  );

CREATE POLICY improvements_insert_owner ON improvement_history
  FOR INSERT WITH CHECK (owner_user_id = auth.uid() OR is_admin_user());

CREATE POLICY improvements_update_owner ON improvement_history
  FOR UPDATE USING (owner_user_id = auth.uid() OR is_admin_user())
  WITH CHECK (owner_user_id = auth.uid() OR is_admin_user());

CREATE POLICY improvements_delete_owner ON improvement_history
  FOR DELETE USING (owner_user_id = auth.uid() OR is_admin_user());

-- Research and provider-rule tables
CREATE POLICY source_registry_read_all ON source_registry
  FOR SELECT USING (TRUE);

CREATE POLICY source_registry_admin_write ON source_registry
  FOR ALL USING (is_admin_user()) WITH CHECK (is_admin_user());

CREATE POLICY prompt_library_read_safe ON prompt_library_items
  FOR SELECT USING (moderation_status = 'safe' OR is_admin_user());

CREATE POLICY prompt_library_admin_write ON prompt_library_items
  FOR ALL USING (is_admin_user()) WITH CHECK (is_admin_user());

CREATE POLICY guide_nodes_read_safe ON guide_knowledge_nodes
  FOR SELECT USING (moderation_status = 'safe' OR is_admin_user());

CREATE POLICY guide_nodes_admin_write ON guide_knowledge_nodes
  FOR ALL USING (is_admin_user()) WITH CHECK (is_admin_user());

CREATE POLICY provider_rules_read_all ON provider_rules
  FOR SELECT USING (TRUE);

CREATE POLICY provider_rules_admin_write ON provider_rules
  FOR ALL USING (is_admin_user()) WITH CHECK (is_admin_user());

CREATE POLICY ingest_runs_admin_only ON content_ingest_runs
  FOR ALL USING (is_admin_user()) WITH CHECK (is_admin_user());

-- Audit and legacy mappings
CREATE POLICY audit_select_own_or_admin ON audit_events
  FOR SELECT USING (actor_user_id = auth.uid() OR is_admin_user());

CREATE POLICY audit_insert_authenticated ON audit_events
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY legacy_mappings_select_admin_or_owner ON legacy_user_mappings
  FOR SELECT USING (user_id = auth.uid() OR is_admin_user());

CREATE POLICY legacy_mappings_insert_self_or_admin ON legacy_user_mappings
  FOR INSERT WITH CHECK (user_id = auth.uid() OR is_admin_user());

CREATE POLICY legacy_mappings_update_self_or_admin ON legacy_user_mappings
  FOR UPDATE USING (user_id = auth.uid() OR is_admin_user())
  WITH CHECK (user_id = auth.uid() OR is_admin_user());

-- =============================================
-- Optional baseline source registry rows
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
