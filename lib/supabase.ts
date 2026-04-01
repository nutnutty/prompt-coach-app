import { createClient, SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

function requireEnv(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is not configured`)
  return value
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
)

export function createAuthedClient(accessToken: string): SupabaseClient {
  return createClient(
    requireEnv('NEXT_PUBLIC_SUPABASE_URL', supabaseUrl),
    requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', supabaseAnonKey),
    {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  )
}

export function createServiceRoleClient(): SupabaseClient {
  return createClient(
    requireEnv('NEXT_PUBLIC_SUPABASE_URL', supabaseUrl),
    requireEnv('SUPABASE_SERVICE_ROLE_KEY', supabaseServiceRoleKey),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  )
}

export type WorkspaceType = 'personal' | 'team'
export type WorkspaceRole = 'owner' | 'admin' | 'editor' | 'viewer'
export type PromptVisibility = 'private' | 'workspace' | 'unlisted_link'
export type PromptPermission = 'view' | 'comment' | 'edit'
export type ModerationStatus = 'safe' | 'review' | 'blocked'

export interface Profile {
  id: string
  email: string | null
  full_name: string | null
  locale: 'th' | 'en'
  is_admin: boolean
  created_at: string
  updated_at: string
}

export interface Workspace {
  id: string
  type: WorkspaceType
  name: string
  owner_user_id: string
  created_at: string
  updated_at: string
}

export interface WorkspaceMember {
  workspace_id: string
  user_id: string
  role: WorkspaceRole
  created_at: string
}

export interface SavedPrompt {
  id: string
  user_id: string | null
  owner_user_id: string
  workspace_id: string
  title: string
  original_prompt: string
  improved_prompt: string | null
  prep_score: number
  model: string
  input_tokens: number
  output_tokens: number
  estimated_cost: number
  tags: string[]
  category: string
  is_favorite: boolean
  visibility: PromptVisibility
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export interface PromptPermissionRecord {
  id: string
  prompt_id: string
  subject_type: 'user' | 'workspace'
  subject_user_id: string | null
  subject_workspace_id: string | null
  permission: PromptPermission
  revoked_at: string | null
  created_at: string
}

export interface PromptShareLink {
  id: string
  prompt_id: string
  token: string
  permission: PromptPermission
  expires_at: string | null
  revoked_at: string | null
  created_at: string
}

export interface PromptLibraryItem {
  id: string
  title: string | null
  prompt_text: string
  type: string | null
  for_devs: boolean
  contributor: string | null
  language: string
  source_url: string
  license: string | null
  moderation_status: ModerationStatus
  last_verified_at: string | null
}

export interface SourceRegistry {
  id: string
  source_key: string
  name: string
  source_type: 'official_docs' | 'research_repo' | 'community_repo'
  base_url: string
  license: string | null
  last_verified_at: string | null
}

export interface ProviderRule {
  id: string
  provider: 'openai' | 'anthropic' | 'google' | 'meta'
  rule_key: string
  rule_value: string
  source_url: string
  verified_at: string | null
}

export interface PromptTemplate {
  id: string
  owner_user_id: string | null
  workspace_id: string | null
  name: string
  template: string
  category: string
  usage_count: number
  is_public: boolean
  created_at: string
  updated_at: string
}
