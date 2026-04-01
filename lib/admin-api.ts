import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext, isAdminUser } from '@/lib/server-auth'

export async function requireAdmin(req: NextRequest) {
  const ctx = await getAuthContext(req)
  if (!ctx) {
    return { ok: false as const, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  const allowedByEnv = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(v => v.trim().toLowerCase())
    .filter(Boolean)

  const byEmail = ctx.user.email ? allowedByEnv.includes(ctx.user.email.toLowerCase()) : false
  const byProfile = await isAdminUser(ctx)

  if (!byEmail && !byProfile) {
    return { ok: false as const, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }

  return { ok: true as const, ctx }
}
