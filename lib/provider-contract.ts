export type Provider = 'openai' | 'anthropic' | 'google' | 'meta'

export interface TranspileInput {
  intent: string
  context?: string
  constraints?: string
  examples?: string
  outputFormat?: string
  provider: Provider
  model?: string
}

export interface ProviderRuleSeed {
  provider: Provider
  rule_key: string
  rule_value: string
  source_url: string
  verified_at: string
}

export interface ContractValidation {
  provider: Provider
  passed: boolean
  failures: string[]
}

const nowIso = () => new Date().toISOString()

export const OFFICIAL_PROVIDER_SOURCES: Record<Provider, string[]> = {
  openai: [
    'https://developers.openai.com/api/docs/guides/prompt-engineering',
    'https://developers.openai.com/api/docs/guides/structured-outputs',
    'https://developers.openai.com/api/docs/guides/function-calling',
  ],
  anthropic: [
    'https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview',
    'https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices#structure-prompts-with-xml-tags',
    'https://docs.anthropic.com/en/api/messages',
  ],
  google: [
    'https://ai.google.dev/gemini-api/docs/text-generation#system-instructions-and-other-configurations',
    'https://ai.google.dev/gemini-api/docs/structured-output',
    'https://ai.google.dev/gemini-api/docs/tokens',
  ],
  meta: [
    'https://github.com/meta-llama/llama-models',
    'https://github.com/meta-llama/llama-models/blob/main/models/llama3_3/prompt_format.md',
  ],
}

export const PROVIDER_RULE_SEEDS: ProviderRuleSeed[] = [
  {
    provider: 'openai',
    rule_key: 'instruction_data_separation',
    rule_value: 'Use instructions/developer guidance separately from user data and context sections.',
    source_url: OFFICIAL_PROVIDER_SOURCES.openai[0],
    verified_at: nowIso(),
  },
  {
    provider: 'openai',
    rule_key: 'structured_output',
    rule_value: 'Use json_schema structured outputs with explicit refusal handling for machine-readable responses.',
    source_url: OFFICIAL_PROVIDER_SOURCES.openai[1],
    verified_at: nowIso(),
  },
  {
    provider: 'anthropic',
    rule_key: 'system_and_xml',
    rule_value: 'Use top-level system instructions and XML tags to separate instructions, context, and input.',
    source_url: OFFICIAL_PROVIDER_SOURCES.anthropic[1],
    verified_at: nowIso(),
  },
  {
    provider: 'google',
    rule_key: 'system_instruction',
    rule_value: 'Use systemInstruction and response schema for structured output paths.',
    source_url: OFFICIAL_PROVIDER_SOURCES.google[0],
    verified_at: nowIso(),
  },
  {
    provider: 'google',
    rule_key: 'token_accounting',
    rule_value: 'Use countTokens and usage metadata for cost/token accounting.',
    source_url: OFFICIAL_PROVIDER_SOURCES.google[2],
    verified_at: nowIso(),
  },
  {
    provider: 'meta',
    rule_key: 'model_specific_prompt_format',
    rule_value: 'Use model-specific prompt format templates from official llama tooling.',
    source_url: OFFICIAL_PROVIDER_SOURCES.meta[0],
    verified_at: nowIso(),
  },
]

function section(title: string, value?: string): string {
  if (!value || !value.trim()) return ''
  return `${title}\n${value.trim()}\n`
}

export function transpilePrompt(input: TranspileInput): string {
  const payload = {
    intent: input.intent.trim(),
    context: (input.context || '').trim(),
    constraints: (input.constraints || '').trim(),
    examples: (input.examples || '').trim(),
    outputFormat: (input.outputFormat || '').trim(),
  }

  if (input.provider === 'openai') {
    return [
      '# Identity',
      'You are Prompt Coach. Follow instructions strictly and keep user data separate from policy instructions.',
      '',
      '# Instructions',
      '- Follow the requested output schema/format exactly.',
      '- If the request is incompatible, return a safe fallback/refusal marker.',
      '- Do not invent missing facts.',
      '',
      '# Context',
      section('Context:', payload.context),
      section('Constraints:', payload.constraints),
      section('Examples:', payload.examples),
      '',
      '# User Input',
      payload.intent,
      payload.outputFormat ? `\nOutput format: ${payload.outputFormat}` : '',
    ].join('\n').trim()
  }

  if (input.provider === 'anthropic') {
    return [
      '<system>',
      'You are Prompt Coach. Respect policy and keep instruction/context/input explicitly separated.',
      '</system>',
      '<instructions>',
      '- Follow requested format exactly.',
      '- Ask for clarification only if strictly required.',
      '- Do not fabricate facts.',
      '</instructions>',
      payload.context ? `<context>${payload.context}</context>` : '',
      payload.constraints ? `<constraints>${payload.constraints}</constraints>` : '',
      payload.examples ? `<examples>${payload.examples}</examples>` : '',
      payload.outputFormat ? `<output_format>${payload.outputFormat}</output_format>` : '',
      `<input>${payload.intent}</input>`,
      '<query>Generate the best possible response for the input above.</query>',
    ]
      .filter(Boolean)
      .join('\n')
      .trim()
  }

  if (input.provider === 'google') {
    return [
      'systemInstruction:',
      '- You are Prompt Coach.',
      '- Enforce schema-compatible responses when requested.',
      '- Keep content grounded in provided context.',
      '',
      'context:',
      payload.context || '(none)',
      '',
      'constraints:',
      payload.constraints || '(none)',
      '',
      'examples:',
      payload.examples || '(none)',
      '',
      'input:',
      payload.intent,
      payload.outputFormat ? `response_schema_hint: ${payload.outputFormat}` : '',
    ]
      .filter(Boolean)
      .join('\n')
      .trim()
  }

  return [
    '<|begin_of_text|>',
    '<|start_header_id|>system<|end_header_id|>',
    'You are Prompt Coach. Follow model-specific prompt format constraints.',
    '<|eot_id|>',
    '<|start_header_id|>user<|end_header_id|>',
    section('Context:', payload.context),
    section('Constraints:', payload.constraints),
    section('Examples:', payload.examples),
    payload.outputFormat ? `Output format: ${payload.outputFormat}\n` : '',
    payload.intent,
    '<|eot_id|>',
  ]
    .join('\n')
    .trim()
}

export function validateProviderContract(provider: Provider, prompt: string): ContractValidation {
  const failures: string[] = []

  if (provider === 'openai') {
    if (!prompt.includes('# Instructions')) failures.push('missing_instructions_section')
    if (!prompt.includes('# User Input')) failures.push('missing_user_input_section')
  }

  if (provider === 'anthropic') {
    if (!prompt.includes('<instructions>')) failures.push('missing_xml_instructions')
    if (!prompt.includes('<input>')) failures.push('missing_xml_input')
  }

  if (provider === 'google') {
    if (!prompt.includes('systemInstruction:')) failures.push('missing_system_instruction')
    if (!prompt.includes('input:')) failures.push('missing_input_block')
  }

  if (provider === 'meta') {
    if (!prompt.includes('<|start_header_id|>system<|end_header_id|>')) failures.push('missing_llama_system_header')
    if (!prompt.includes('<|start_header_id|>user<|end_header_id|>')) failures.push('missing_llama_user_header')
  }

  return {
    provider,
    passed: failures.length === 0,
    failures,
  }
}
