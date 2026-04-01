import { describe, expect, it } from 'vitest'
import {
  OFFICIAL_PROVIDER_SOURCES,
  PROVIDER_RULE_SEEDS,
  transpilePrompt,
  validateProviderContract,
} from './provider-contract'

describe('provider-contract source coverage', () => {
  it('has official sources for every provider', () => {
    expect(Object.keys(OFFICIAL_PROVIDER_SOURCES).sort()).toEqual(['anthropic', 'google', 'meta', 'openai'])

    for (const provider of Object.keys(OFFICIAL_PROVIDER_SOURCES) as Array<keyof typeof OFFICIAL_PROVIDER_SOURCES>) {
      expect(OFFICIAL_PROVIDER_SOURCES[provider].length).toBeGreaterThan(0)
      for (const source of OFFICIAL_PROVIDER_SOURCES[provider]) {
        expect(source.startsWith('https://')).toBe(true)
      }
    }
  })

  it('contains at least one rule seed per provider', () => {
    const providers = new Set(PROVIDER_RULE_SEEDS.map(seed => seed.provider))
    expect(Array.from(providers).sort()).toEqual(['anthropic', 'google', 'meta', 'openai'])
  })
})

describe('provider-contract transpiler', () => {
  it('generates valid OpenAI contract prompt', () => {
    const prompt = transpilePrompt({
      provider: 'openai',
      intent: 'Summarize this contract.',
      context: 'Legal review',
      constraints: 'No legal advice',
      outputFormat: 'JSON',
    })
    const validation = validateProviderContract('openai', prompt)
    expect(validation.passed).toBe(true)
    expect(validation.failures).toHaveLength(0)
  })

  it('generates valid Anthropic XML contract prompt', () => {
    const prompt = transpilePrompt({
      provider: 'anthropic',
      intent: 'Classify support tickets',
      context: 'SaaS support queue',
      constraints: 'Return compact output',
    })
    const validation = validateProviderContract('anthropic', prompt)
    expect(validation.passed).toBe(true)
    expect(prompt).toContain('<instructions>')
    expect(prompt).toContain('<input>')
  })

  it('generates valid Google systemInstruction contract prompt', () => {
    const prompt = transpilePrompt({
      provider: 'google',
      intent: 'Generate release notes',
      context: 'Weekly changelog',
      outputFormat: 'Markdown list',
    })
    const validation = validateProviderContract('google', prompt)
    expect(validation.passed).toBe(true)
    expect(prompt).toContain('systemInstruction:')
  })

  it('generates valid Meta llama header format', () => {
    const prompt = transpilePrompt({
      provider: 'meta',
      intent: 'Extract action items',
      context: 'Meeting transcript',
    })
    const validation = validateProviderContract('meta', prompt)
    expect(validation.passed).toBe(true)
    expect(prompt).toContain('<|start_header_id|>system<|end_header_id|>')
    expect(prompt).toContain('<|start_header_id|>user<|end_header_id|>')
  })

  it('fails validation when required markers are missing', () => {
    const validation = validateProviderContract('anthropic', 'plain text only')
    expect(validation.passed).toBe(false)
    expect(validation.failures).toContain('missing_xml_instructions')
  })
})
