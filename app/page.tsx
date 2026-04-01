'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { SignInButton, SignUpButton, UserButton, useAuth, useUser } from '@clerk/nextjs'
import {
  BookOpen,
  Calculator,
  Copy,
  History,
  Link as LinkIcon,
  RefreshCw,
  Search,
  Settings2,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react'
import {
  PromptLibraryItem,
  PromptShareLink,
  PromptVisibility,
  SavedPrompt,
  Workspace,
} from '@/lib/db-types'
import { FeatureGuidePanel } from '@/app/components/feature-guide-panel'
import { JourneyChecklist } from '@/app/components/journey-checklist'
import { isClerkConfigured } from '@/lib/clerk'
import { GuideTab } from '@/lib/feature-guides'
import {
  AnalysisResult,
  MODEL_CATALOG,
  PROVIDER_LABELS,
  ProviderType,
  analyzePrompt,
  calculateCost,
  estimateTokens,
  getDefaultModel,
  getModelPricing,
} from '@/lib/analyzer'
import { FEATURE_FLAGS } from '@/lib/flags'
import { Locale, t } from '@/lib/i18n'
import { DEFAULT_JOURNEY_MODE, JourneyMode, isJourneyMode } from '@/lib/journey-modes'
import { Provider, transpilePrompt, validateProviderContract } from '@/lib/provider-contract'

const TABS = [
  { id: 'calculator', icon: Calculator },
  { id: 'analyzer', icon: Search },
  { id: 'studio', icon: Sparkles },
  { id: 'history', icon: History },
  { id: 'team', icon: Users },
  { id: 'shared', icon: Share2 },
  { id: 'library', icon: BookOpen },
  { id: 'reference', icon: Settings2 },
] as const

type AppTab = GuideTab
type JourneyProgressState = Record<JourneyMode, Record<string, boolean>>
const JOURNEY_STORAGE_KEY = 'prompt-coach-journey'

function createEmptyJourneyProgress(): JourneyProgressState {
  return {
    beginner: {},
    power_user: {},
    team_admin: {},
  }
}

function getLegacyUserId(): string {
  if (typeof window === 'undefined') return ''
  const current = localStorage.getItem('prompt-coach-user-id')
  const old = localStorage.getItem('claude-coach-user-id')

  if (!current && old) {
    localStorage.setItem('prompt-coach-user-id', old)
    return old
  }

  if (current) return current

  const generated = `legacy_${Math.random().toString(36).slice(2, 14)}`
  localStorage.setItem('prompt-coach-user-id', generated)
  return generated
}

function visibilityLabel(locale: Locale, visibility: PromptVisibility): string {
  if (visibility === 'workspace') return t(locale, 'accessWorkspace')
  if (visibility === 'unlisted_link') return t(locale, 'accessShared')
  return t(locale, 'accessPrivate')
}

function tabLabel(locale: Locale, tab: AppTab): string {
  if (tab === 'team') return t(locale, 'teamPrompts')
  if (tab === 'shared') return t(locale, 'sharedWithMe')
  return t(locale, tab)
}

function publicShareUrl(token: string): string {
  if (typeof window === 'undefined') return `/shared/${token}`
  return `${window.location.origin}/shared/${token}`
}

export default function Home() {
  const { isLoaded, userId } = useAuth()
  const { user } = useUser()

  const [activeTab, setActiveTab] = useState<AppTab>('calculator')
  const [journeyMode, setJourneyMode] = useState<JourneyMode>(DEFAULT_JOURNEY_MODE)
  const [journeyProgress, setJourneyProgress] = useState<JourneyProgressState>(() => createEmptyJourneyProgress())
  const [locale, setLocale] = useState<Locale>('th')
  const [authMessage, setAuthMessage] = useState('')
  const [workspaces, setWorkspaces] = useState<Array<Workspace & { role: string }>>([])
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState('')
  const [newWorkspaceName, setNewWorkspaceName] = useState('')
  const [isBootstrapping, setIsBootstrapping] = useState(false)

  const [inputPrompt, setInputPrompt] = useState('')
  const [outputTokens, setOutputTokens] = useState(500)
  const [selectedProvider, setSelectedProvider] = useState<ProviderType>('anthropic')
  const [selectedModel, setSelectedModel] = useState<string>(getDefaultModel('anthropic'))
  const [inputRate, setInputRate] = useState<number>(3)
  const [outputRate, setOutputRate] = useState<number>(15)
  const [requestCount, setRequestCount] = useState(1)
  const [useCaching, setUseCaching] = useState(false)
  const [useBatch, setUseBatch] = useState(false)

  const [analyzeText, setAnalyzeText] = useState('')
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null)
  const [promptTitle, setPromptTitle] = useState('')
  const [saveStatus, setSaveStatus] = useState('')

  const [studioProvider, setStudioProvider] = useState<Provider>('openai')
  const [studioIntent, setStudioIntent] = useState('')
  const [studioContext, setStudioContext] = useState('')
  const [studioConstraints, setStudioConstraints] = useState('')
  const [studioExamples, setStudioExamples] = useState('')
  const [studioOutputFormat, setStudioOutputFormat] = useState('')
  const [studioResult, setStudioResult] = useState('')
  const [studioValidation, setStudioValidation] = useState<{ passed: boolean; failures: string[] } | null>(null)

  const [prompts, setPrompts] = useState<SavedPrompt[]>([])
  const [teamPrompts, setTeamPrompts] = useState<SavedPrompt[]>([])
  const [sharedPrompts, setSharedPrompts] = useState<SavedPrompt[]>([])
  const [libraryItems, setLibraryItems] = useState<PromptLibraryItem[]>([])
  const [listLoading, setListLoading] = useState(false)

  const [sharingPrompt, setSharingPrompt] = useState<SavedPrompt | null>(null)
  const [shareVisibility, setShareVisibility] = useState<PromptVisibility>('private')
  const [sharePermission, setSharePermission] = useState<'view' | 'comment' | 'edit'>('view')
  const [shareExpiryDays, setShareExpiryDays] = useState(7)
  const [generatedLink, setGeneratedLink] = useState('')
  const [shareLinks, setShareLinks] = useState<PromptShareLink[]>([])

  const [adminActionStatus, setAdminActionStatus] = useState('')
  const [recentlyDeletedPromptId, setRecentlyDeletedPromptId] = useState('')
  const [recentlyDeletedPromptTitle, setRecentlyDeletedPromptTitle] = useState('')
  const [restoreStatus, setRestoreStatus] = useState('')

  const selectedWorkspace = useMemo(
    () => workspaces.find(w => w.id === selectedWorkspaceId) || null,
    [workspaces, selectedWorkspaceId]
  )
  const activeJourneyProgress = useMemo(() => journeyProgress[journeyMode] || {}, [journeyMode, journeyProgress])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const savedLocale = localStorage.getItem('prompt-coach-locale')
    if (savedLocale === 'th' || savedLocale === 'en') {
      setLocale(savedLocale)
      return
    }
    const browserLocale = navigator.language.toLowerCase()
    setLocale(browserLocale.startsWith('th') ? 'th' : 'en')
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined') localStorage.setItem('prompt-coach-locale', locale)
  }, [locale])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const raw = localStorage.getItem(JOURNEY_STORAGE_KEY)
    if (!raw) return

    try {
      const parsed = JSON.parse(raw) as {
        mode?: string
        progress?: Record<string, Record<string, boolean>>
      }

      if (parsed.mode && isJourneyMode(parsed.mode)) {
        setJourneyMode(parsed.mode)
      }

      if (parsed.progress && typeof parsed.progress === 'object') {
        const next = createEmptyJourneyProgress()
        for (const mode of Object.keys(next) as JourneyMode[]) {
          const modeProgress = parsed.progress[mode]
          if (!modeProgress || typeof modeProgress !== 'object') continue
          for (const [stepId, done] of Object.entries(modeProgress)) {
            if (done === true) next[mode][stepId] = true
          }
        }
        setJourneyProgress(next)
      }
    } catch {
      localStorage.removeItem(JOURNEY_STORAGE_KEY)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    localStorage.setItem(
      JOURNEY_STORAGE_KEY,
      JSON.stringify({
        mode: journeyMode,
        progress: journeyProgress,
      })
    )
  }, [journeyMode, journeyProgress])

  useEffect(() => {
    setSelectedModel(getDefaultModel(selectedProvider))
  }, [selectedProvider])

  useEffect(() => {
    const pricing = getModelPricing(selectedProvider, selectedModel)
    if (pricing) {
      setInputRate(pricing.input)
      setOutputRate(pricing.output)
    }
  }, [selectedProvider, selectedModel])

  const authFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const response = await fetch(url, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init.headers || {}),
      },
    })
    const json = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(json.error || 'Request failed')
    return json
  }, [])

  const bootstrapAuthSession = useCallback(async () => {
    if (!FEATURE_FLAGS.authRequired || !userId) return
    setIsBootstrapping(true)
    try {
      const response = await authFetch('/api/auth/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          legacyUserId: getLegacyUserId(),
          locale,
        }),
      })

      const loadedWorkspaces = (response.workspaces || []) as Array<Workspace & { role: string }>
      setWorkspaces(loadedWorkspaces)

      const fromStorage = typeof window !== 'undefined' ? localStorage.getItem('prompt-coach-workspace-id') : ''
      const selected =
        loadedWorkspaces.find(w => w.id === fromStorage)?.id ||
        response.defaultWorkspaceId ||
        loadedWorkspaces[0]?.id ||
        ''

      if (selected) {
        setSelectedWorkspaceId(selected)
        if (typeof window !== 'undefined') localStorage.setItem('prompt-coach-workspace-id', selected)
      }
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Bootstrap failed')
    } finally {
      setIsBootstrapping(false)
    }
  }, [authFetch, locale, userId])

  useEffect(() => {
    if (!userId) return
    bootstrapAuthSession()
  }, [userId, bootstrapAuthSession])

  const loadPrompts = useCallback(async () => {
    if (!userId || !selectedWorkspaceId) return
    setListLoading(true)
    try {
      const result = await authFetch(`/api/prompts?scope=mine&workspaceId=${encodeURIComponent(selectedWorkspaceId)}`)
      setPrompts((result.prompts || []) as SavedPrompt[])
    } finally {
      setListLoading(false)
    }
  }, [authFetch, selectedWorkspaceId, userId])

  const loadTeamPrompts = useCallback(async () => {
    if (!userId || !selectedWorkspaceId) return
    const result = await authFetch(`/api/prompts?scope=team&workspaceId=${encodeURIComponent(selectedWorkspaceId)}`)
    setTeamPrompts((result.prompts || []) as SavedPrompt[])
  }, [authFetch, selectedWorkspaceId, userId])

  const loadSharedWithMe = useCallback(async () => {
    if (!userId) return
    const result = await authFetch('/api/prompts?scope=shared')
    setSharedPrompts((result.prompts || []) as SavedPrompt[])
  }, [authFetch, userId])

  const loadLibrary = useCallback(async () => {
    if (!FEATURE_FLAGS.externalLibrary || !userId) return
    const result = await authFetch('/api/library')
    setLibraryItems((result.items || []) as PromptLibraryItem[])
  }, [authFetch, userId])

  useEffect(() => {
    if (!userId || !selectedWorkspaceId) return
    localStorage.setItem('prompt-coach-workspace-id', selectedWorkspaceId)
    loadPrompts()
    loadTeamPrompts()
    loadSharedWithMe()
    loadLibrary()
  }, [userId, selectedWorkspaceId, loadPrompts, loadTeamPrompts, loadSharedWithMe, loadLibrary])

  const inputTokens = estimateTokens(inputPrompt)
  const cost = calculateCost(
    inputTokens,
    outputTokens,
    {
      inputRatePerMillion: inputRate,
      outputRatePerMillion: outputRate,
    },
    { caching: useCaching, batch: useBatch, requestCount }
  )

  const handleAnalyze = () => {
    if (!analyzeText.trim()) return
    setAnalysis(analyzePrompt(analyzeText))
  }

  const handleSavePrompt = async () => {
    if (!userId || !selectedWorkspaceId || !analyzeText.trim()) return

    const result = analysis || analyzePrompt(analyzeText)
    try {
      await authFetch('/api/prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: getLegacyUserId(),
          owner_user_id: userId,
          workspace_id: selectedWorkspaceId,
          title: promptTitle || 'Untitled',
          original_prompt: analyzeText,
          improved_prompt: result.improvedPrompt,
          prep_score: result.scores.total,
          model: `${selectedProvider}:${selectedModel}`,
          input_tokens: estimateTokens(analyzeText),
          output_tokens: outputTokens,
          estimated_cost: cost.totalCost,
          warnings: result.warnings,
          suggestions: result.suggestions,
          visibility: 'private',
        }),
      })
      setSaveStatus(t(locale, 'success'))
      setPromptTitle('')
      loadPrompts()
    } catch (error) {
      setSaveStatus(error instanceof Error ? error.message : t(locale, 'failed'))
    }
  }

  const handleDeletePrompt = async (promptId: string, promptTitle: string) => {
    try {
      await authFetch(`/api/prompts/${promptId}`, { method: 'DELETE' })
      setPrompts(prev => prev.filter(item => item.id !== promptId))
      setTeamPrompts(prev => prev.filter(item => item.id !== promptId))
      setSharedPrompts(prev => prev.filter(item => item.id !== promptId))
      setRecentlyDeletedPromptId(promptId)
      setRecentlyDeletedPromptTitle(promptTitle)
      setRestoreStatus('')
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Delete failed')
    }
  }

  const handleRestorePrompt = async () => {
    if (!recentlyDeletedPromptId) return
    try {
      setRestoreStatus(t(locale, 'loading'))
      await authFetch(`/api/prompts/${recentlyDeletedPromptId}/restore`, { method: 'POST' })
      setRestoreStatus(t(locale, 'success'))
      setRecentlyDeletedPromptId('')
      setRecentlyDeletedPromptTitle('')
      loadPrompts()
      loadTeamPrompts()
      loadSharedWithMe()
    } catch (error) {
      setRestoreStatus(error instanceof Error ? error.message : t(locale, 'failed'))
    }
  }

  const handleFavoritePrompt = async (promptId: string, isFavorite: boolean) => {
    await authFetch(`/api/prompts/${promptId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'favorite', is_favorite: !isFavorite }),
    })
    setPrompts(prev => prev.map(item => (item.id === promptId ? { ...item, is_favorite: !isFavorite } : item)))
  }

  const openSharePrompt = async (prompt: SavedPrompt) => {
    setSharingPrompt(prompt)
    setShareVisibility(prompt.visibility)
    setSharePermission('view')
    setShareExpiryDays(7)
    setGeneratedLink('')
    setShareLinks([])

    try {
      const result = await authFetch(`/api/prompts/${prompt.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'list_links' }),
      })
      setShareLinks((result.links || []) as PromptShareLink[])
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Failed to load share links')
    }
  }

  const handleUpdateVisibility = async () => {
    if (!sharingPrompt) return
    try {
      await authFetch(`/api/prompts/${sharingPrompt.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'set_visibility', visibility: shareVisibility }),
      })
      setPrompts(prev => prev.map(item => (item.id === sharingPrompt.id ? { ...item, visibility: shareVisibility } : item)))
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Failed to update visibility')
    }
  }

  const handleCreateShareLink = async () => {
    if (!sharingPrompt) return
    try {
      const result = await authFetch(`/api/prompts/${sharingPrompt.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'create_link',
          permission: sharePermission,
          expiresInDays: shareExpiryDays,
        }),
      })
      const url = typeof window !== 'undefined' ? `${window.location.origin}${result.publicUrl}` : result.publicUrl
      setGeneratedLink(url)
      setShareLinks(prev => [result.shareLink as PromptShareLink, ...prev])
      setShareVisibility('unlisted_link')
      setPrompts(prev => prev.map(item => (item.id === sharingPrompt.id ? { ...item, visibility: 'unlisted_link' } : item)))
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Failed to create share link')
    }
  }

  const handleRevokeShareLink = async (input?: { linkId?: string; token?: string }) => {
    if (!sharingPrompt) return
    const fallbackToken = generatedLink ? generatedLink.split('/').pop() : ''
    const linkId = input?.linkId || ''
    const token = input?.token || fallbackToken
    if (!linkId && !token) return

    try {
      await authFetch(`/api/prompts/${sharingPrompt.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'revoke_link', linkId, token }),
      })
      setShareLinks(prev => prev.filter(link => link.id !== linkId && link.token !== token))
      if (generatedLink.endsWith(`/${token}`)) setGeneratedLink('')
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Failed to revoke link')
    }
  }

  const handleCreateWorkspace = async () => {
    if (!newWorkspaceName.trim()) return
    try {
      const result = await authFetch('/api/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'team', name: newWorkspaceName.trim() }),
      })
      const created = result.workspace as Workspace & { role: string }
      setWorkspaces(prev => [created, ...prev])
      setSelectedWorkspaceId(created.id)
      setNewWorkspaceName('')
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Failed to create workspace')
    }
  }

  const copyText = async (text: string) => {
    await navigator.clipboard.writeText(text)
  }

  const runAdminAction = async (path: string, successLabel: string) => {
    try {
      setAdminActionStatus(t(locale, 'loading'))
      await authFetch(path, { method: 'POST' })
      setAdminActionStatus(successLabel)
      loadLibrary()
    } catch (error) {
      setAdminActionStatus(error instanceof Error ? error.message : t(locale, 'failed'))
    }
  }

  const runStudio = () => {
    const output = transpilePrompt({
      provider: studioProvider,
      intent: studioIntent,
      context: studioContext,
      constraints: studioConstraints,
      examples: studioExamples,
      outputFormat: studioOutputFormat,
    })
    setStudioResult(output)
    const validation = validateProviderContract(studioProvider, output)
    setStudioValidation({ passed: validation.passed, failures: validation.failures })
  }

  const handleJourneyModeChange = (mode: JourneyMode) => {
    setJourneyMode(mode)
  }

  const handleJourneyGoToTab = (tab: GuideTab) => {
    setActiveTab(tab)
  }

  const handleJourneyToggleStep = (stepId: string, done: boolean) => {
    setJourneyProgress(prev => {
      const modeState = { ...(prev[journeyMode] || {}) }
      if (done) modeState[stepId] = true
      else delete modeState[stepId]

      return {
        ...prev,
        [journeyMode]: modeState,
      }
    })
  }

  if (!isClerkConfigured) {
    return (
      <main className="pt-24 px-6 max-w-3xl mx-auto">
        <div className="glass-card p-6">
          <h1 className="text-2xl font-bold mb-2">Prompt Coach</h1>
          <p className="text-sm text-on-surface-variant">
            Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `NEON_DATABASE_URL` to continue.
          </p>
        </div>
      </main>
    )
  }

  if (!isLoaded || isBootstrapping) {
    return (
      <main className="pt-24 px-6 max-w-3xl mx-auto">
        <div className="glass-card p-6 flex items-center gap-2 text-sm">
          <RefreshCw className="animate-spin" size={16} />
          {t(locale, 'loading')}
        </div>
      </main>
    )
  }

  if (FEATURE_FLAGS.authRequired && !userId) {
    return (
      <main className="pt-24 px-6 max-w-md mx-auto">
        <div className="glass-card p-6 space-y-4">
          <h1 className="text-2xl font-bold">{t(locale, 'signIn')}</h1>
          <p className="text-xs text-on-surface-variant">
            {locale === 'th' ? 'หากยังไม่มีบัญชี ให้กด Sign Up ก่อน' : 'If you do not have an account yet, start with Sign Up.'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <SignInButton mode="modal">
              <button className="btn-primary w-full">{t(locale, 'signIn')}</button>
            </SignInButton>
            <SignUpButton mode="modal">
              <button className="btn-secondary w-full">{locale === 'th' ? 'Sign Up' : 'Sign Up'}</button>
            </SignUpButton>
          </div>
        </div>
      </main>
    )
  }

  return (
    <div className="min-h-screen pb-28 md:pb-10">
      <header className="glass-header fixed top-0 left-0 right-0 z-50 px-4 py-3 md:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xl">🎯</span>
          <h1 className="font-bold tracking-tight">{t(locale, 'appName')}</h1>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={locale}
            onChange={e => setLocale(e.target.value as Locale)}
            className="p-2 rounded-lg text-xs"
            aria-label={t(locale, 'locale')}
          >
            <option value="th">TH</option>
            <option value="en">EN</option>
          </select>

          {FEATURE_FLAGS.workspaces && (
            <select
              value={selectedWorkspaceId}
              onChange={e => setSelectedWorkspaceId(e.target.value)}
              className="p-2 rounded-lg text-xs min-w-40"
            >
              {workspaces.map(workspace => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name} ({workspace.role})
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-2 text-xs">
            <span className="hidden md:inline text-on-surface-variant">{user?.primaryEmailAddress?.emailAddress || userId}</span>
            <UserButton afterSignOutUrl="/" />
          </div>
        </div>
      </header>

      <main className="pt-24 px-6 max-w-6xl mx-auto space-y-6">
        {authMessage && <div className="glass-card p-3 text-xs">{authMessage}</div>}

        {FEATURE_FLAGS.workspaces && (
          <section className="glass-card p-4 flex items-center gap-3 flex-wrap">
            <strong className="text-sm">{t(locale, 'workspace')}:</strong>
            <span className="text-xs text-on-surface-variant">{selectedWorkspace?.name || '-'}</span>
            <input
              value={newWorkspaceName}
              onChange={e => setNewWorkspaceName(e.target.value)}
              className="p-2 rounded-lg text-xs"
              placeholder={t(locale, 'createWorkspace')}
            />
            <button className="btn-secondary text-xs" onClick={handleCreateWorkspace}>
              {t(locale, 'createWorkspace')}
            </button>
          </section>
        )}

        <JourneyChecklist
          locale={locale}
          mode={journeyMode}
          activeTab={activeTab}
          progress={activeJourneyProgress}
          onModeChange={handleJourneyModeChange}
          onGoToTab={handleJourneyGoToTab}
          onToggleStep={handleJourneyToggleStep}
        />

        <FeatureGuidePanel tab={activeTab} locale={locale} />

        <nav className="hidden md:flex items-center gap-3 flex-wrap">
          {TABS.map(tab => {
            const Icon = tab.icon
            return (
              <button
                key={tab.id}
                className={`btn-secondary text-xs ${activeTab === tab.id ? 'ring-2 ring-violet-300' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={14} className="inline mr-1" />
                {tabLabel(locale, tab.id)}
              </button>
            )
          })}
        </nav>

        {activeTab === 'calculator' && (
          <section className="glass-card p-6 space-y-5">
            <h2 className="text-2xl font-bold">{t(locale, 'calculator')}</h2>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-3">
                <select className="w-full p-3 rounded-xl" value={selectedProvider} onChange={e => setSelectedProvider(e.target.value as ProviderType)}>
                  {Object.entries(PROVIDER_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
                <select className="w-full p-3 rounded-xl" value={selectedModel} onChange={e => setSelectedModel(e.target.value)}>
                  {MODEL_CATALOG[selectedProvider].map(model => (
                    <option key={model.id} value={model.id}>
                      {model.label}
                    </option>
                  ))}
                </select>
                <textarea
                  className="w-full h-40 p-3 rounded-xl"
                  value={inputPrompt}
                  onChange={e => setInputPrompt(e.target.value)}
                  placeholder={t(locale, 'prompt')}
                />
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" className="p-2 rounded-xl" value={inputRate} onChange={e => setInputRate(Number(e.target.value) || 0)} />
                  <input type="number" className="p-2 rounded-xl" value={outputRate} onChange={e => setOutputRate(Number(e.target.value) || 0)} />
                  <input type="number" className="p-2 rounded-xl" value={requestCount} onChange={e => setRequestCount(Number(e.target.value) || 1)} />
                  <input type="number" className="p-2 rounded-xl" value={outputTokens} onChange={e => setOutputTokens(Number(e.target.value) || 0)} />
                </div>
                <label className="text-xs inline-flex items-center gap-2">
                  <input type="checkbox" checked={useCaching} onChange={e => setUseCaching(e.target.checked)} /> Caching
                </label>
                <label className="text-xs inline-flex items-center gap-2 ml-4">
                  <input type="checkbox" checked={useBatch} onChange={e => setUseBatch(e.target.checked)} /> Batch
                </label>
              </div>
              <div className="space-y-2 text-sm">
                <p>Input tokens: {inputTokens.toLocaleString()}</p>
                <p>Output tokens: {outputTokens.toLocaleString()}</p>
                <p>Input cost: ${cost.inputCost.toFixed(6)}</p>
                <p>Output cost: ${cost.outputCost.toFixed(6)}</p>
                <p>Total cost: ${cost.totalCost.toFixed(6)}</p>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'analyzer' && (
          <section className="glass-card p-6 space-y-4">
            <h2 className="text-2xl font-bold">{t(locale, 'analyzer')}</h2>
            <textarea
              className="w-full h-44 p-3 rounded-xl"
              value={analyzeText}
              onChange={e => setAnalyzeText(e.target.value)}
              placeholder={t(locale, 'prompt')}
            />
            <button className="btn-primary" onClick={handleAnalyze}>
              {t(locale, 'analyzer')}
            </button>

            {analysis && (
              <div className="space-y-3 text-sm">
                <p>PREP: {analysis.scores.total}/100</p>
                <p>Warnings: {analysis.warnings.length}</p>
                <p>Suggestions: {analysis.suggestions.length}</p>
                {analysis.improvedPrompt && <pre className="code-block text-xs">{analysis.improvedPrompt}</pre>}

                <input
                  className="w-full p-2 rounded-lg"
                  value={promptTitle}
                  onChange={e => setPromptTitle(e.target.value)}
                  placeholder={t(locale, 'title')}
                />
                <button className="btn-secondary" onClick={handleSavePrompt}>
                  {t(locale, 'save')}
                </button>
                {saveStatus && <p className="text-xs text-on-surface-variant">{saveStatus}</p>}
              </div>
            )}
          </section>
        )}

        {activeTab === 'studio' && (
          <section className="glass-card p-6 space-y-4">
            <h2 className="text-2xl font-bold">{t(locale, 'studio')}</h2>
            <select value={studioProvider} onChange={e => setStudioProvider(e.target.value as Provider)} className="p-2 rounded-lg">
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="google">Google Gemini</option>
              <option value="meta">Meta Llama</option>
            </select>
            <textarea className="w-full h-24 p-2 rounded-lg" value={studioIntent} onChange={e => setStudioIntent(e.target.value)} placeholder="Intent" />
            <textarea className="w-full h-20 p-2 rounded-lg" value={studioContext} onChange={e => setStudioContext(e.target.value)} placeholder="Context" />
            <textarea className="w-full h-20 p-2 rounded-lg" value={studioConstraints} onChange={e => setStudioConstraints(e.target.value)} placeholder="Constraints" />
            <textarea className="w-full h-20 p-2 rounded-lg" value={studioExamples} onChange={e => setStudioExamples(e.target.value)} placeholder="Examples" />
            <input className="w-full p-2 rounded-lg" value={studioOutputFormat} onChange={e => setStudioOutputFormat(e.target.value)} placeholder="Output format" />
            <button className="btn-primary" onClick={runStudio}>
              Transpile
            </button>
            {studioValidation && (
              <p className={`text-xs ${studioValidation.passed ? 'text-emerald-600' : 'text-rose-500'}`}>
                {studioValidation.passed ? 'Contract check passed' : `Contract failed: ${studioValidation.failures.join(', ')}`}
              </p>
            )}
            {studioResult && <pre className="code-block text-xs">{studioResult}</pre>}
          </section>
        )}

        {activeTab === 'history' && (
          <section className="glass-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">{t(locale, 'history')}</h2>
              <button className="btn-secondary text-xs" onClick={loadPrompts}>
                {t(locale, 'refresh')}
              </button>
            </div>
            {recentlyDeletedPromptId ? (
              <div className="rounded-xl border border-amber-300/30 bg-amber-500/10 p-3 text-xs flex items-center justify-between gap-2 flex-wrap">
                <span>
                  {t(locale, 'deletedPrompt')}: {recentlyDeletedPromptTitle || recentlyDeletedPromptId}
                </span>
                <button className="btn-secondary text-xs" onClick={handleRestorePrompt}>
                  {t(locale, 'undoDelete')}
                </button>
              </div>
            ) : null}
            {restoreStatus ? <p className="text-xs text-on-surface-variant">{restoreStatus}</p> : null}
            {listLoading ? <p className="text-xs">{t(locale, 'loading')}</p> : null}
            {prompts.length === 0 ? <p className="text-sm text-on-surface-variant">{t(locale, 'noData')}</p> : null}
            {prompts.map(prompt => (
              <article key={prompt.id} className="p-4 rounded-xl border border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="font-semibold">{prompt.title}</h3>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="badge">{visibilityLabel(locale, prompt.visibility)}</span>
                    <button className="btn-secondary text-xs" onClick={() => void openSharePrompt(prompt)}>
                      <Share2 size={12} className="inline mr-1" />
                      {t(locale, 'share')}
                    </button>
                    <button className="btn-secondary text-xs" onClick={() => handleFavoritePrompt(prompt.id, prompt.is_favorite)}>
                      {prompt.is_favorite ? '★' : '☆'}
                    </button>
                    <button className="btn-secondary text-xs" onClick={() => handleDeletePrompt(prompt.id, prompt.title)}>
                      Delete
                    </button>
                  </div>
                </div>
                <p className="text-xs text-on-surface-variant">{prompt.original_prompt.slice(0, 220)}</p>
                <div className="text-[11px] text-on-surface-variant flex gap-3">
                  <span>{prompt.prep_score}/100</span>
                  <span>{prompt.model}</span>
                  <span>${prompt.estimated_cost?.toFixed(6)}</span>
                </div>
              </article>
            ))}
          </section>
        )}

        {activeTab === 'team' && (
          <section className="glass-card p-6 space-y-3">
            <h2 className="text-2xl font-bold">{t(locale, 'teamPrompts')}</h2>
            {teamPrompts.length === 0 ? <p className="text-sm text-on-surface-variant">{t(locale, 'noData')}</p> : null}
            {teamPrompts.map(prompt => (
              <article key={prompt.id} className="p-4 rounded-xl border border-white/10">
                <h3 className="font-semibold">{prompt.title}</h3>
                <p className="text-xs text-on-surface-variant mt-1">{prompt.original_prompt.slice(0, 220)}</p>
                <span className="badge mt-2 inline-block">{visibilityLabel(locale, prompt.visibility)}</span>
              </article>
            ))}
          </section>
        )}

        {activeTab === 'shared' && (
          <section className="glass-card p-6 space-y-3">
            <h2 className="text-2xl font-bold">{t(locale, 'sharedWithMe')}</h2>
            {sharedPrompts.length === 0 ? <p className="text-sm text-on-surface-variant">{t(locale, 'noData')}</p> : null}
            {sharedPrompts.map(prompt => (
              <article key={prompt.id} className="p-4 rounded-xl border border-white/10">
                <h3 className="font-semibold">{prompt.title}</h3>
                <p className="text-xs text-on-surface-variant mt-1">{prompt.original_prompt.slice(0, 220)}</p>
                <span className="badge mt-2 inline-block">{visibilityLabel(locale, prompt.visibility)}</span>
              </article>
            ))}
          </section>
        )}

        {activeTab === 'library' && (
          <section className="glass-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-2xl font-bold">{t(locale, 'library')}</h2>
              <div className="text-xs text-on-surface-variant">{t(locale, 'trustStrip')}</div>
            </div>

            <div className="flex gap-2 flex-wrap">
              <button className="btn-secondary text-xs" onClick={() => runAdminAction('/api/admin/ingest/prompts-chat', t(locale, 'success'))}>
                {t(locale, 'runIngestPrompts')}
              </button>
              <button className="btn-secondary text-xs" onClick={() => runAdminAction('/api/admin/ingest/prompt-guide', t(locale, 'success'))}>
                {t(locale, 'runIngestGuide')}
              </button>
              <button className="btn-secondary text-xs" onClick={() => runAdminAction('/api/admin/refresh/provider-rules', t(locale, 'success'))}>
                {t(locale, 'runRefreshRules')}
              </button>
            </div>
            {adminActionStatus && <p className="text-xs text-on-surface-variant">{adminActionStatus}</p>}

            {libraryItems.length === 0 ? <p className="text-sm text-on-surface-variant">{t(locale, 'noData')}</p> : null}
            {libraryItems.map(item => (
              <article key={item.id} className="p-4 rounded-xl border border-white/10 space-y-2">
                <h3 className="font-semibold">{item.title || item.type || 'Prompt'}</h3>
                <p className="text-xs text-on-surface-variant whitespace-pre-wrap line-clamp-4">{item.prompt_text}</p>
                <div className="text-[11px] text-on-surface-variant flex flex-wrap gap-3">
                  <span>{t(locale, 'source')}: {item.source_url}</span>
                  <span>{t(locale, 'license')}: {item.license || '-'}</span>
                  <span>
                    {t(locale, 'lastVerified')}:{' '}
                    {item.last_verified_at ? new Date(item.last_verified_at).toLocaleDateString(locale === 'th' ? 'th-TH' : 'en-US') : '-'}
                  </span>
                </div>
              </article>
            ))}
          </section>
        )}

        {activeTab === 'reference' && (
          <section className="glass-card p-6 space-y-2 text-sm">
            <h2 className="text-2xl font-bold">{t(locale, 'reference')}</h2>
            <p>Feature flags: ENABLE_AUTH_REQUIRED, ENABLE_WORKSPACES, ENABLE_PROMPT_SHARING, ENABLE_EXTERNAL_LIBRARY</p>
            <p>Default prompt visibility: private</p>
            <p>Share-link default expiry: 7 days</p>
            <p>Provider contracts: OpenAI / Anthropic / Google / Meta</p>
          </section>
        )}
      </main>

      <nav className="md:hidden fixed bottom-4 left-0 right-0 z-50 px-3">
        <div className="floating-nav w-full rounded-2xl py-2 px-2 overflow-x-auto">
          <div className="flex min-w-max gap-2">
            {TABS.map(tab => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-2 rounded-xl text-xs inline-flex items-center gap-1 ${activeTab === tab.id ? 'bg-white/20' : ''}`}
                >
                  <Icon size={14} />
                  {tabLabel(locale, tab.id)}
                </button>
              )
            })}
          </div>
        </div>
      </nav>

      {sharingPrompt && (
        <div className="fixed inset-0 z-[70] bg-black/40 flex items-center justify-center px-4">
          <div className="glass-card w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">{t(locale, 'sharePrompt')}</h3>
              <button className="btn-secondary text-xs" onClick={() => setSharingPrompt(null)}>
                {t(locale, 'close')}
              </button>
            </div>

            <p className="text-sm text-on-surface-variant">{sharingPrompt.title}</p>

            <div className="grid md:grid-cols-2 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs text-on-surface-variant">{t(locale, 'visibility')}</span>
                <select value={shareVisibility} onChange={e => setShareVisibility(e.target.value as PromptVisibility)} className="w-full p-2 rounded-lg">
                  <option value="private">private</option>
                  <option value="workspace">workspace</option>
                  <option value="unlisted_link">unlisted_link</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs text-on-surface-variant">{t(locale, 'permission')}</span>
                <select value={sharePermission} onChange={e => setSharePermission(e.target.value as 'view' | 'comment' | 'edit')} className="w-full p-2 rounded-lg">
                  <option value="view">view</option>
                  <option value="comment">comment</option>
                  <option value="edit">edit</option>
                </select>
              </label>
            </div>

            <label className="space-y-1 text-sm block">
              <span className="text-xs text-on-surface-variant">{t(locale, 'expiresInDays')}</span>
              <input
                type="number"
                value={shareExpiryDays}
                min={1}
                max={90}
                onChange={e => setShareExpiryDays(Math.max(1, Math.min(90, Number(e.target.value) || 7)))}
                className="w-full p-2 rounded-lg"
              />
            </label>

            <div className="flex gap-2 flex-wrap">
              <button className="btn-secondary text-xs" onClick={handleUpdateVisibility}>
                {t(locale, 'save')} {t(locale, 'visibility')}
              </button>
              <button className="btn-primary text-xs" onClick={handleCreateShareLink}>
                <LinkIcon size={12} className="inline mr-1" />
                {t(locale, 'generateLink')}
              </button>
              {generatedLink && (
                <button className="btn-secondary text-xs" onClick={() => handleRevokeShareLink()}>
                  {t(locale, 'revokeLink')}
                </button>
              )}
            </div>

            {generatedLink && (
              <div className="p-3 rounded-xl border border-white/10 text-xs break-all">
                <div className="flex items-center justify-between gap-2">
                  <span>{generatedLink}</span>
                  <button
                    className="btn-secondary text-xs"
                    onClick={async () => {
                      await copyText(generatedLink)
                      setAuthMessage(`${t(locale, 'copyLink')} ${t(locale, 'success')}`)
                    }}
                  >
                    <Copy size={12} className="inline mr-1" />
                    {t(locale, 'copyLink')}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs text-on-surface-variant">{t(locale, 'shareLinks')}</p>
              {shareLinks.length === 0 ? (
                <p className="text-xs text-on-surface-variant">{t(locale, 'noShareLinks')}</p>
              ) : (
                shareLinks.map(link => {
                  const url = publicShareUrl(link.token)
                  const expired = Boolean(link.expires_at && new Date(link.expires_at).getTime() < Date.now())
                  return (
                    <div key={link.id} className="p-2 rounded-lg border border-white/10 text-xs break-all space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="badge">{link.permission}</span>
                        {expired ? <span className="badge">expired</span> : null}
                      </div>
                      <div>{url}</div>
                      <div className="flex gap-2">
                        <button
                          className="btn-secondary text-xs"
                          onClick={async () => {
                            await copyText(url)
                            setAuthMessage(`${t(locale, 'copyLink')} ${t(locale, 'success')}`)
                          }}
                        >
                          <Copy size={12} className="inline mr-1" />
                          {t(locale, 'copyLink')}
                        </button>
                        <button className="btn-secondary text-xs" onClick={() => handleRevokeShareLink({ linkId: link.id, token: link.token })}>
                          {t(locale, 'revokeLink')}
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
