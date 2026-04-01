'use client'

import { GuideTab } from '@/lib/feature-guides'
import { Locale } from '@/lib/i18n'
import { JourneyMode, getJourneyModeDefinition, getJourneyModeOptions } from '@/lib/journey-modes'

type Props = {
  locale: Locale
  mode: JourneyMode
  activeTab: GuideTab
  progress: Record<string, boolean>
  onModeChange: (mode: JourneyMode) => void
  onGoToTab: (tab: GuideTab) => void
  onToggleStep: (stepId: string, done: boolean) => void
}

const LABELS: Record<
  Locale,
  {
    heading: string
    mode: string
    progress: string
    done: string
    go: string
    markDone: string
    markTodo: string
    nextStep: string
    complete: string
  }
> = {
  th: {
    heading: 'Guided Journey',
    mode: 'โหมด',
    progress: 'ความคืบหน้า',
    done: 'เสร็จแล้ว',
    go: 'เปิดแท็บ',
    markDone: 'ทำเสร็จแล้ว',
    markTodo: 'ยังไม่เสร็จ',
    nextStep: 'ขั้นตอนแนะนำถัดไป',
    complete: 'ครบทุกขั้นตอนแล้ว',
  },
  en: {
    heading: 'Guided Journey',
    mode: 'Mode',
    progress: 'Progress',
    done: 'done',
    go: 'Open tab',
    markDone: 'Mark done',
    markTodo: 'Mark todo',
    nextStep: 'Recommended next step',
    complete: 'All steps completed',
  },
}

export function JourneyChecklist({ locale, mode, activeTab, progress, onModeChange, onGoToTab, onToggleStep }: Props) {
  const labels = LABELS[locale]
  const modeOptions = getJourneyModeOptions(locale)
  const definition = getJourneyModeDefinition(mode)
  const completed = definition.steps.filter(step => progress[step.id]).length
  const nextPending = definition.steps.find(step => !progress[step.id]) || null

  return (
    <section className="glass-card p-4 md:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-base md:text-lg font-bold tracking-tight">{labels.heading}</h2>
        <span className="badge">{labels.progress}: {completed}/{definition.steps.length}</span>
      </div>

      <div className="space-y-2">
        <p className="text-xs text-on-surface-variant uppercase tracking-wide">{labels.mode}</p>
        <div className="grid gap-2 md:grid-cols-3">
          {modeOptions.map(option => (
            <button
              key={option.mode}
              className={`rounded-xl border p-3 text-left transition ${mode === option.mode ? 'border-violet-400/40 bg-violet-400/10' : 'border-white/10 hover:border-violet-300/30'}`}
              onClick={() => onModeChange(option.mode)}
            >
              <div className="text-sm font-semibold">{option.label}</div>
              <p className="text-xs text-on-surface-variant mt-1">{option.summary}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-white/10 p-3 space-y-2">
        <p className="text-xs text-on-surface-variant uppercase tracking-wide">{labels.nextStep}</p>
        {nextPending ? (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <p className="text-sm font-semibold">{nextPending.title[locale]}</p>
              <p className="text-xs text-on-surface-variant">{nextPending.description[locale]}</p>
            </div>
            <button className="btn-secondary text-xs" onClick={() => onGoToTab(nextPending.tab)}>
              {labels.go}
            </button>
          </div>
        ) : (
          <p className="text-sm text-emerald-500">{labels.complete}</p>
        )}
      </div>

      <div className="space-y-2">
        {definition.steps.map(step => {
          const isDone = Boolean(progress[step.id])
          const isActive = activeTab === step.tab
          return (
            <article key={step.id} className={`rounded-xl border p-3 ${isActive ? 'border-violet-300/40 bg-violet-300/10' : 'border-white/10'}`}>
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <p className="text-sm font-semibold">{step.title[locale]}</p>
                  <p className="text-xs text-on-surface-variant mt-1">{step.description[locale]}</p>
                  <p className="text-[11px] text-on-surface-variant mt-1">Tab: {step.tab}</p>
                </div>
                <span className="badge">{isDone ? labels.done : 'todo'}</span>
              </div>

              <div className="flex gap-2 mt-3">
                <button className="btn-secondary text-xs" onClick={() => onGoToTab(step.tab)}>
                  {labels.go}
                </button>
                <button className="btn-secondary text-xs" onClick={() => onToggleStep(step.id, !isDone)}>
                  {isDone ? labels.markTodo : labels.markDone}
                </button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
