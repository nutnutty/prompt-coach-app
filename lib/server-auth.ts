import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { getSql, SqlClient } from '@/lib/neon'

export interface AuthContext {
  user: {
    id: string
    email: string | null
  }
  sql: SqlClient
}

function getPrimaryEmail(user: Awaited<ReturnType<typeof currentUser>>): string | null {
  if (!user) return null
  const primary = user.emailAddresses.find(email => email.id === user.primaryEmailAddressId)
  return primary?.emailAddress || user.emailAddresses[0]?.emailAddress || null
}

export async function getAuthContext(_req?: NextRequest): Promise<AuthContext | null> {
  const authResult = await auth()
  if (!authResult?.userId) return null

  const user = await currentUser()

  return {
    user: {
      id: authResult.userId,
      email: getPrimaryEmail(user),
    },
    sql: getSql(),
  }
}

export async function isAdminUser(ctx: AuthContext): Promise<boolean> {
  const rows = await ctx.sql<{ is_admin: boolean }[]>`
    SELECT is_admin
    FROM profiles
    WHERE id = ${ctx.user.id}
    LIMIT 1
  `

  return Boolean(rows[0]?.is_admin)
}
