'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { AlertCircle, CheckCircle2, Copy, ShieldAlert } from 'lucide-react'

interface SharedPromptPayload {
  prompt: {
    id: string
    title: string
    original_prompt: string
    improved_prompt: string | null
    prep_score: number
    model: string
    visibility: string
    updated_at: string
  }
  permission: 'view' | 'comment' | 'edit'
}

type Locale = 'th' | 'en'

const sharedText: Record<
  Locale,
  {
    heading: string
    loading: string
    accessError: string
    noData: string
    shared: string
    permission: string
    originalPrompt: string
    improvedPrompt: string
    copy: string
    copied: string
    lastUpdated: string
    status: string
    errors: {
      expired: string
      missing: string
      forbidden: string
      invalid: string
      unknown: string
    }
  }
> = {
  th: {
    heading: 'Prompt ที่แชร์จาก Prompt Coach',
    loading: 'กำลังโหลด Prompt ที่แชร์...',
    accessError: 'เกิดข้อผิดพลาดการเข้าถึง',
    noData: 'ไม่พบข้อมูล Prompt ที่แชร์',
    shared: 'Shared',
    permission: 'สิทธิ์',
    originalPrompt: 'Prompt ต้นฉบับ',
    improvedPrompt: 'Prompt ปรับปรุง',
    copy: 'คัดลอก',
    copied: 'คัดลอกแล้ว',
    lastUpdated: 'อัปเดตล่าสุด',
    status: 'สถานะ',
    errors: {
      expired: 'ลิงก์นี้หมดอายุหรือถูกยกเลิกแล้ว',
      missing: 'Prompt นี้ไม่มีอยู่แล้ว',
      forbidden: 'คุณไม่มีสิทธิ์เข้าถึง Prompt นี้',
      invalid: 'ลิงก์แชร์ไม่ถูกต้อง',
      unknown: 'ไม่สามารถโหลด Prompt ที่แชร์ได้',
    },
  },
  en: {
    heading: 'Prompt Coach shared prompt',
    loading: 'Loading shared prompt...',
    accessError: 'Access error',
    noData: 'No shared data found.',
    shared: 'Shared',
    permission: 'Permission',
    originalPrompt: 'Original Prompt',
    improvedPrompt: 'Improved Prompt',
    copy: 'Copy',
    copied: 'Copied to clipboard',
    lastUpdated: 'Last updated',
    status: 'Status',
    errors: {
      expired: 'This share link has expired or was revoked.',
      missing: 'This prompt is no longer available.',
      forbidden: 'You do not have permission to access this prompt.',
      invalid: 'Invalid share link.',
      unknown: 'Unable to load this shared prompt.',
    },
  },
}

function errorMessage(status: number, fallback: string, locale: Locale): string {
  const text = sharedText[locale]
  if (status === 410) return text.errors.expired
  if (status === 404) return text.errors.missing
  if (status === 403) return text.errors.forbidden
  if (status === 400) return text.errors.invalid
  return fallback || text.errors.unknown
}

export default function SharedPromptPage() {
  const params = useParams<{ token: string }>()
  const token = useMemo(() => (typeof params?.token === 'string' ? params.token : ''), [params])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusCode, setStatusCode] = useState<number | null>(null)
  const [payload, setPayload] = useState<SharedPromptPayload | null>(null)
  const [copyStatus, setCopyStatus] = useState('')
  const [locale, setLocale] = useState<Locale>('th')

  useEffect(() => {
    if (typeof window === 'undefined') return
    const browserLocale = navigator.language.toLowerCase()
    setLocale(browserLocale.startsWith('th') ? 'th' : 'en')
  }, [])

  useEffect(() => {
    if (!token) return

    let isMounted = true
    setLoading(true)
    setError('')
    setStatusCode(null)

    fetch(`/api/shared/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async response => {
        const json = await response.json().catch(() => ({}))

        if (!response.ok) {
          const message = errorMessage(response.status, typeof json?.error === 'string' ? json.error : '', locale)
          throw { status: response.status, message }
        }

        return json as SharedPromptPayload
      })
      .then(json => {
        if (!isMounted) return
        setPayload(json)
      })
      .catch((e: { status?: number; message?: string } | Error) => {
        if (!isMounted) return
        if ('status' in e && typeof e.status === 'number') setStatusCode(e.status)
        setError(e instanceof Error ? e.message : e.message || 'Unable to load shared prompt')
      })
      .finally(() => {
        if (!isMounted) return
        setLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [token, locale])

  const copyPrompt = async (text: string) => {
    await navigator.clipboard.writeText(text)
    setCopyStatus(sharedText[locale].copied)
    setTimeout(() => setCopyStatus(''), 1500)
  }

  const text = sharedText[locale]

  return (
    <main className="min-h-screen px-4 py-10 md:px-6 md:py-14 max-w-4xl mx-auto">
      <section className="glass-card p-6 md:p-8 space-y-4">
        <div className="flex items-center gap-2 text-sm text-on-surface-variant">
          <CheckCircle2 size={16} />
          {text.heading}
        </div>

        {loading ? <div className="text-sm text-on-surface-variant">{text.loading}</div> : null}

        {!loading && error ? (
          <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-4 text-sm space-y-2">
            <div className="inline-flex items-center gap-2 font-semibold">
              {statusCode === 410 ? <ShieldAlert size={16} /> : <AlertCircle size={16} />}
              {text.accessError}
            </div>
            <p>{error}</p>
            <p className="text-xs opacity-80">
              {text.status}: {statusCode || 'unknown'}
            </p>
          </div>
        ) : null}

        {!loading && payload ? (
          <article className="space-y-4">
            <header className="space-y-2">
              <h1 className="text-2xl font-bold">{payload.prompt.title}</h1>
              <div className="text-xs text-on-surface-variant flex flex-wrap gap-2">
                <span className="badge">{text.shared}</span>
                <span className="badge">
                  {text.permission}: {payload.permission}
                </span>
                <span className="badge">PREP {payload.prompt.prep_score}/100</span>
                <span className="badge">{payload.prompt.model}</span>
              </div>
            </header>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{text.originalPrompt}</h2>
                <button className="btn-secondary text-xs" onClick={() => copyPrompt(payload.prompt.original_prompt)}>
                  <Copy size={12} className="inline mr-1" />
                  {text.copy}
                </button>
              </div>
              <pre className="code-block text-xs whitespace-pre-wrap">{payload.prompt.original_prompt}</pre>
            </div>

            {payload.prompt.improved_prompt ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">{text.improvedPrompt}</h2>
                  <button className="btn-secondary text-xs" onClick={() => copyPrompt(payload.prompt.improved_prompt || '')}>
                    <Copy size={12} className="inline mr-1" />
                    {text.copy}
                  </button>
                </div>
                <pre className="code-block text-xs whitespace-pre-wrap">{payload.prompt.improved_prompt}</pre>
              </div>
            ) : null}

            <footer className="text-xs text-on-surface-variant">
              {text.lastUpdated}: {new Date(payload.prompt.updated_at).toLocaleString(locale === 'th' ? 'th-TH' : 'en-US')}
            </footer>

            {copyStatus ? (
              <div className="inline-flex items-center gap-2 text-xs text-emerald-600">
                <CheckCircle2 size={12} />
                {copyStatus}
              </div>
            ) : null}
          </article>
        ) : null}

        {!loading && !payload && !error ? (
          <div className="rounded-xl border border-amber-300/40 bg-amber-500/10 p-4 text-sm inline-flex items-center gap-2">
            <AlertCircle size={16} />
            {text.noData}
          </div>
        ) : null}
      </section>
    </main>
  )
}
