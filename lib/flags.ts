function flag(name: string, defaultValue: boolean): boolean {
  const raw = process.env[name]
  if (!raw) return defaultValue
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase())
}

export const FEATURE_FLAGS = {
  authRequired: flag('ENABLE_AUTH_REQUIRED', true),
  workspaces: flag('ENABLE_WORKSPACES', true),
  promptSharing: flag('ENABLE_PROMPT_SHARING', true),
  externalLibrary: flag('ENABLE_EXTERNAL_LIBRARY', true),
} as const

export type FeatureFlags = typeof FEATURE_FLAGS
