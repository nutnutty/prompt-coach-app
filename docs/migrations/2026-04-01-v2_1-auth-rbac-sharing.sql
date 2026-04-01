-- Prompt Coach v2.1 migration for existing deployments
-- Applies secure auth/RBAC/sharing foundations on top of legacy schema.

BEGIN;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1) Core identity/workspace tables
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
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

-- 2) Legacy mapping table used during 1-2 release transition
CREATE TABLE IF NOT EXISTS legacy_user_mappings (
  legacy_user_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3) Evolve saved_prompts for secure ownership + sharing
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'workspace', 'unlisted_link'));
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id);
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id);
ALTER TABLE saved_prompts ADD COLUMN IF NOT EXISTS analysis JSONB DEFAULT '{}';

-- Bring legacy tables forward to auth/workspace model
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE;

ALTER TABLE prompt_templates ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE prompt_templates ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE prompt_templates ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE improvement_history ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_sessions_owner_user_id ON sessions(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_workspace_id ON sessions(workspace_id);
CREATE INDEX IF NOT EXISTS idx_templates_owner_user_id ON prompt_templates(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_templates_workspace_id ON prompt_templates(workspace_id);
CREATE INDEX IF NOT EXISTS idx_user_stats_owner_user_id ON user_stats(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_improvement_history_owner_user_id ON improvement_history(owner_user_id);

-- Normalize old model values for compatibility
UPDATE saved_prompts
SET model = CASE model
  WHEN 'haiku' THEN 'anthropic:haiku'
  WHEN 'sonnet' THEN 'anthropic:sonnet'
  WHEN 'opus' THEN 'anthropic:opus'
  ELSE model
END
WHERE model IN ('haiku', 'sonnet', 'opus');

-- Backfill owner_user_id when mapping is available
UPDATE saved_prompts sp
SET owner_user_id = lm.user_id,
    created_by = COALESCE(sp.created_by, lm.user_id),
    updated_by = COALESCE(sp.updated_by, lm.user_id)
FROM legacy_user_mappings lm
WHERE sp.owner_user_id IS NULL
  AND sp.user_id = lm.legacy_user_id;

-- Ensure personal workspaces exist for mapped legacy users
INSERT INTO workspaces (type, name, owner_user_id)
SELECT
  'personal',
  COALESCE(p.email, 'User') || ' Personal',
  lm.user_id
FROM legacy_user_mappings lm
LEFT JOIN profiles p ON p.id = lm.user_id
WHERE NOT EXISTS (
  SELECT 1 FROM workspaces w
  WHERE w.owner_user_id = lm.user_id
    AND w.type = 'personal'
);

-- Backfill workspace and owner columns on legacy tables
UPDATE saved_prompts sp
SET workspace_id = w.id
FROM workspaces w
WHERE sp.workspace_id IS NULL
  AND sp.owner_user_id = w.owner_user_id
  AND w.type = 'personal';

UPDATE sessions s
SET owner_user_id = lm.user_id
FROM legacy_user_mappings lm
WHERE s.owner_user_id IS NULL
  AND s.user_id = lm.legacy_user_id;

UPDATE sessions s
SET workspace_id = w.id
FROM workspaces w
WHERE s.workspace_id IS NULL
  AND s.owner_user_id = w.owner_user_id
  AND w.type = 'personal';

UPDATE prompt_templates pt
SET owner_user_id = lm.user_id
FROM legacy_user_mappings lm
WHERE pt.owner_user_id IS NULL
  AND pt.user_id = lm.legacy_user_id;

UPDATE prompt_templates pt
SET workspace_id = w.id
FROM workspaces w
WHERE pt.workspace_id IS NULL
  AND pt.owner_user_id = w.owner_user_id
  AND w.type = 'personal';

UPDATE user_stats us
SET owner_user_id = lm.user_id
FROM legacy_user_mappings lm
WHERE us.owner_user_id IS NULL
  AND us.user_id = lm.legacy_user_id;

UPDATE improvement_history ih
SET owner_user_id = lm.user_id
FROM legacy_user_mappings lm
WHERE ih.owner_user_id IS NULL
  AND ih.user_id = lm.legacy_user_id;

-- 4) Sharing tables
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

-- 5) Research integration tables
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
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6) Audit table
CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id),
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7) Remove permissive MVP policies and re-enable secure RLS
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_prompts ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE source_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_library_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE guide_knowledge_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE provider_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_ingest_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE legacy_user_mappings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own sessions" ON sessions;
DROP POLICY IF EXISTS "Users can manage own prompts" ON saved_prompts;
DROP POLICY IF EXISTS "Users can manage own templates" ON prompt_templates;
DROP POLICY IF EXISTS "Users can manage own stats" ON user_stats;
DROP POLICY IF EXISTS "Users can manage own improvements" ON improvement_history;

-- Helper functions used by RLS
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

-- Profiles
DROP POLICY IF EXISTS profiles_select_own ON profiles;
DROP POLICY IF EXISTS profiles_insert_own ON profiles;
DROP POLICY IF EXISTS profiles_update_own ON profiles;

CREATE POLICY profiles_select_own ON profiles
  FOR SELECT USING (id = auth.uid() OR is_admin_user());

CREATE POLICY profiles_insert_own ON profiles
  FOR INSERT WITH CHECK (id = auth.uid());

CREATE POLICY profiles_update_own ON profiles
  FOR UPDATE USING (id = auth.uid() OR is_admin_user())
  WITH CHECK (id = auth.uid() OR is_admin_user());

-- Workspaces
DROP POLICY IF EXISTS workspaces_select_member ON workspaces;
DROP POLICY IF EXISTS workspaces_insert_owner ON workspaces;
DROP POLICY IF EXISTS workspaces_update_owner_admin ON workspaces;
DROP POLICY IF EXISTS workspaces_delete_owner_admin ON workspaces;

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
DROP POLICY IF EXISTS workspace_members_select_visible ON workspace_members;
DROP POLICY IF EXISTS workspace_members_insert_owner_admin ON workspace_members;
DROP POLICY IF EXISTS workspace_members_update_owner_admin ON workspace_members;
DROP POLICY IF EXISTS workspace_members_delete_owner_admin ON workspace_members;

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

-- Saved prompts
DROP POLICY IF EXISTS prompts_select_accessible ON saved_prompts;
DROP POLICY IF EXISTS prompts_insert_owner_editor ON saved_prompts;
DROP POLICY IF EXISTS prompts_update_owner_or_permission ON saved_prompts;
DROP POLICY IF EXISTS prompts_delete_owner_or_permission ON saved_prompts;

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
DROP POLICY IF EXISTS prompt_permissions_select_accessible ON prompt_permissions;
DROP POLICY IF EXISTS prompt_permissions_insert_editors ON prompt_permissions;
DROP POLICY IF EXISTS prompt_permissions_update_editors ON prompt_permissions;
DROP POLICY IF EXISTS prompt_permissions_delete_editors ON prompt_permissions;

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
DROP POLICY IF EXISTS prompt_share_links_select_owner ON prompt_share_links;
DROP POLICY IF EXISTS prompt_share_links_insert_editors ON prompt_share_links;
DROP POLICY IF EXISTS prompt_share_links_update_editors ON prompt_share_links;
DROP POLICY IF EXISTS prompt_share_links_delete_editors ON prompt_share_links;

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

-- Sessions, templates, stats, improvements
DROP POLICY IF EXISTS sessions_select_owner_or_workspace ON sessions;
DROP POLICY IF EXISTS sessions_insert_editor ON sessions;
DROP POLICY IF EXISTS sessions_update_owner_or_editor ON sessions;
DROP POLICY IF EXISTS sessions_delete_owner_or_admin ON sessions;

CREATE POLICY sessions_select_owner_or_workspace ON sessions
  FOR SELECT USING (
    owner_user_id = auth.uid()
    OR (workspace_id IS NOT NULL AND is_workspace_member(workspace_id))
    OR is_admin_user()
  );

CREATE POLICY sessions_insert_editor ON sessions
  FOR INSERT WITH CHECK (
    owner_user_id = auth.uid()
    AND (workspace_id IS NULL OR is_workspace_editor(workspace_id))
  );

CREATE POLICY sessions_update_owner_or_editor ON sessions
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

CREATE POLICY sessions_delete_owner_or_admin ON sessions
  FOR DELETE USING (
    owner_user_id = auth.uid()
    OR (workspace_id IS NOT NULL AND workspace_role(workspace_id) IN ('owner', 'admin'))
    OR is_admin_user()
  );

DROP POLICY IF EXISTS prompt_templates_select_accessible ON prompt_templates;
DROP POLICY IF EXISTS prompt_templates_insert_owner ON prompt_templates;
DROP POLICY IF EXISTS prompt_templates_update_owner ON prompt_templates;
DROP POLICY IF EXISTS prompt_templates_delete_owner ON prompt_templates;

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

DROP POLICY IF EXISTS user_stats_select_own ON user_stats;
DROP POLICY IF EXISTS user_stats_insert_own ON user_stats;
DROP POLICY IF EXISTS user_stats_update_own ON user_stats;

CREATE POLICY user_stats_select_own ON user_stats
  FOR SELECT USING (owner_user_id = auth.uid() OR is_admin_user());

CREATE POLICY user_stats_insert_own ON user_stats
  FOR INSERT WITH CHECK (owner_user_id = auth.uid() OR is_admin_user());

CREATE POLICY user_stats_update_own ON user_stats
  FOR UPDATE USING (owner_user_id = auth.uid() OR is_admin_user())
  WITH CHECK (owner_user_id = auth.uid() OR is_admin_user());

DROP POLICY IF EXISTS improvements_select_accessible ON improvement_history;
DROP POLICY IF EXISTS improvements_insert_owner ON improvement_history;
DROP POLICY IF EXISTS improvements_update_owner ON improvement_history;
DROP POLICY IF EXISTS improvements_delete_owner ON improvement_history;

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

-- Research/provider and admin tables
DROP POLICY IF EXISTS source_registry_read_all ON source_registry;
DROP POLICY IF EXISTS source_registry_admin_write ON source_registry;
DROP POLICY IF EXISTS prompt_library_read_safe ON prompt_library_items;
DROP POLICY IF EXISTS prompt_library_admin_write ON prompt_library_items;
DROP POLICY IF EXISTS guide_nodes_read_safe ON guide_knowledge_nodes;
DROP POLICY IF EXISTS guide_nodes_admin_write ON guide_knowledge_nodes;
DROP POLICY IF EXISTS provider_rules_read_all ON provider_rules;
DROP POLICY IF EXISTS provider_rules_admin_write ON provider_rules;
DROP POLICY IF EXISTS ingest_runs_admin_only ON content_ingest_runs;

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
DROP POLICY IF EXISTS audit_select_own_or_admin ON audit_events;
DROP POLICY IF EXISTS audit_insert_authenticated ON audit_events;
DROP POLICY IF EXISTS legacy_mappings_select_admin_or_owner ON legacy_user_mappings;
DROP POLICY IF EXISTS legacy_mappings_insert_self_or_admin ON legacy_user_mappings;
DROP POLICY IF EXISTS legacy_mappings_update_self_or_admin ON legacy_user_mappings;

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

COMMIT;
