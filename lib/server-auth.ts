import { NextRequest } from 'next/server'
import { User } from '@supabase/supabase-js'
import { createAuthedClient } from '@/lib/supabase'

export interface AuthContext {
  accessToken: string
  user: User
  client: ReturnType<typeof createAuthedClient>
}

function parseBearerToken(headerValue: string | null): string | null {
  if (!headerValue) return null
  const match = headerValue.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

export async function getAuthContext(req: NextRequest): Promise<AuthContext | null> {
  const accessToken = parseBearerToken(req.headers.get('authorization'))
  if (!accessToken) return null

  const client = createAuthedClient(accessToken)
  const { data, error } = await client.auth.getUser(accessToken)
  if (error || !data.user) return null

  return {
    accessToken,
    user: data.user,
    client,
  }
}

export async function isAdminUser(ctx: AuthContext): Promise<boolean> {
  const { data, error } = await ctx.client
    .from('profiles')
    .select('is_admin')
    .eq('id', ctx.user.id)
    .single()

  if (error) return false
  return Boolean(data?.is_admin)
}
