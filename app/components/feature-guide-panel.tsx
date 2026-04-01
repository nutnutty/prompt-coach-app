'use client'

import { GuideTab, getFeatureGuide } from '@/lib/feature-guides'
import { Locale } from '@/lib/i18n'

type Props = {
  tab: GuideTab
  locale: Locale
}

const SECTION_LABELS: Record<Locale, { heading: string; purpose: string; inputs: string; processing: string; outputs: string; nextActions: string }> = {
  th: {
    heading: 'คู่มือการใช้งานแท็บนี้',
    purpose: 'ทำอะไร',
    inputs: 'ต้องใส่อะไร (Input)',
    processing: 'ระบบทำอะไรให้',
    outputs: 'จะได้อะไร (Output)',
    nextActions: 'ควรทำอะไรต่อ',
  },
  en: {
    heading: 'How This Tab Works',
    purpose: 'Purpose',
    inputs: 'Required Inputs',
    processing: 'Processing',
    outputs: 'Outputs',
    nextActions: 'Next Actions',
  },
}

function renderList(items: string[]) {
  return (
    <ul className="space-y-1 text-sm text-on-surface-variant list-disc pl-5">
      {items.map(item => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function FeatureGuidePanel({ tab, locale }: Props) {
  const labels = SECTION_LABELS[locale]
  const guide = getFeatureGuide(locale, tab)

  return (
    <section className="glass-card p-4 md:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-base md:text-lg font-bold tracking-tight">{labels.heading}</h2>
        <span className="badge uppercase">{tab}</span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <article className="rounded-xl border border-white/10 p-3 space-y-2">
          <h3 className="text-sm font-semibold">{labels.purpose}</h3>
          <p className="text-sm text-on-surface-variant">{guide.purpose}</p>
        </article>

        <article className="rounded-xl border border-white/10 p-3 space-y-2">
          <h3 className="text-sm font-semibold">{labels.inputs}</h3>
          {renderList(guide.inputs)}
        </article>

        <article className="rounded-xl border border-white/10 p-3 space-y-2">
          <h3 className="text-sm font-semibold">{labels.processing}</h3>
          {renderList(guide.processing)}
        </article>

        <article className="rounded-xl border border-white/10 p-3 space-y-2">
          <h3 className="text-sm font-semibold">{labels.outputs}</h3>
          {renderList(guide.outputs)}
        </article>
      </div>

      <article className="rounded-xl border border-white/10 p-3 space-y-2">
        <h3 className="text-sm font-semibold">{labels.nextActions}</h3>
        {renderList(guide.nextActions)}
      </article>
    </section>
  )
}
