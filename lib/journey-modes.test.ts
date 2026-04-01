import { describe, expect, it } from 'vitest'
import { GUIDE_TABS } from './feature-guides'
import {
  DEFAULT_JOURNEY_MODE,
  JOURNEY_MODE_ORDER,
  getJourneyModeDefinition,
  getJourneyModeOptions,
  isJourneyMode,
} from './journey-modes'

describe('journey modes', () => {
  it('has a valid default mode and validator behavior', () => {
    expect(JOURNEY_MODE_ORDER).toContain(DEFAULT_JOURNEY_MODE)
    expect(isJourneyMode('beginner')).toBe(true)
    expect(isJourneyMode('power_user')).toBe(true)
    expect(isJourneyMode('team_admin')).toBe(true)
    expect(isJourneyMode('unknown')).toBe(false)
  })

  it('keeps every step mapped to a valid tab with unique step ids per mode', () => {
    const validTabs = new Set(GUIDE_TABS)

    for (const mode of JOURNEY_MODE_ORDER) {
      const definition = getJourneyModeDefinition(mode)
      expect(definition.steps.length).toBeGreaterThan(0)

      const ids = new Set<string>()
      for (const step of definition.steps) {
        expect(validTabs.has(step.tab)).toBe(true)
        expect(ids.has(step.id)).toBe(false)
        ids.add(step.id)

        expect(step.title.th.trim().length).toBeGreaterThan(0)
        expect(step.title.en.trim().length).toBeGreaterThan(0)
        expect(step.description.th.trim().length).toBeGreaterThan(0)
        expect(step.description.en.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it('returns localized mode options for th and en', () => {
    for (const locale of ['th', 'en'] as const) {
      const options = getJourneyModeOptions(locale)
      expect(options).toHaveLength(JOURNEY_MODE_ORDER.length)

      for (const option of options) {
        expect(option.label.trim().length).toBeGreaterThan(0)
        expect(option.summary.trim().length).toBeGreaterThan(0)
      }
    }
  })
})
