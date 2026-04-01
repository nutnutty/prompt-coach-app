import postgres from 'postgres'

const databaseUrl = process.env.NEON_DATABASE_URL

export const isNeonConfigured = Boolean(databaseUrl)

let cachedSql: postgres.Sql | null = null

function requireDatabaseUrl(): string {
  if (!databaseUrl) {
    throw new Error('NEON_DATABASE_URL is not configured')
  }
  return databaseUrl
}

export function getSql(): postgres.Sql {
  if (cachedSql) return cachedSql
  cachedSql = postgres(requireDatabaseUrl(), {
    ssl: 'require',
    max: 5,
    prepare: true,
  })
  return cachedSql
}

export type SqlClient = postgres.Sql
