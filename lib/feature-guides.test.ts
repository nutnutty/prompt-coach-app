import { describe, expect, it } from 'vitest'
import { GUIDE_TABS, getFeatureGuide } from './feature-guides'

describe('feature guides', () => {
  it('returns non-empty sections for every tab and locale', () => {
    for (const locale of ['th', 'en'] as const) {
      for (const tab of GUIDE_TABS) {
        const guide = getFeatureGuide(locale, tab)
        expect(guide.purpose.trim().length).toBeGreaterThan(0)

        for (const section of [guide.inputs, guide.processing, guide.outputs, guide.nextActions]) {
          expect(section.length).toBeGreaterThan(0)
          for (const item of section) {
            expect(item.trim().length).toBeGreaterThan(0)
          }
        }
      }
    }
  })

  it('keeps guide tab coverage in sync with primary app tabs', () => {
    expect(GUIDE_TABS).toEqual(['calculator', 'analyzer', 'studio', 'history', 'team', 'shared', 'library', 'reference'])
  })
})
