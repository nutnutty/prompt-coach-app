// Prompt Analysis and Improvement Engine

export interface AnalysisResult {
  scores: {
    plan: number
    request: number
    example: number
    precise: number
    total: number
  }
  warnings: string[]
  suggestions: string[]
  estimatedIterations: number
  improvedPrompt: string | null
}

// Keywords for analysis
const GOAL_KEYWORDS = ['เป้าหมาย', 'ต้องการ', 'อยากได้', 'ช่วย', 'ทำ', 'สร้าง', 'เขียน', 'goal', 'want', 'need', 'create', 'write', 'make', 'build']
const CONTEXT_KEYWORDS = ['บริบท', 'เพราะ', 'สำหรับ', 'เพื่อ', 'ใช้', 'context', 'because', 'for', 'to use']
const CONSTRAINT_KEYWORDS = ['ข้อจำกัด', 'format', 'รูปแบบ', 'ความยาว', 'สั้น', 'ยาว', 'bullet', 'paragraph', 'table', 'จำนวน', 'ไม่เกิน', 'constraint', 'limit']
const EXAMPLE_KEYWORDS = ['ตัวอย่าง', 'example', 'เช่น', 'แบบนี้', 'ลักษณะ', 'like this', 'such as']
const VAGUE_KEYWORDS = ['อะไรสักอย่าง', 'ลองดู', 'น่าจะ', 'คงจะ', 'อาจจะ', 'something', 'maybe', 'perhaps', 'might', 'could be']
const OUTPUT_FORMAT_KEYWORDS = ['ตอบเป็น', 'output', 'ผลลัพธ์', 'ให้เป็น', 'format as', 'respond with']

export type ProviderType = 'anthropic' | 'openai' | 'google' | 'meta'

export interface ModelPricing {
  id: string
  label: string
  input: number
  output: number
  note?: string
}

export const PROVIDER_LABELS: Record<ProviderType, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google Gemini',
  meta: 'Meta Llama',
}

export const MODEL_CATALOG: Record<ProviderType, ModelPricing[]> = {
  anthropic: [
    { id: 'haiku', label: 'Haiku 4.5', input: 1, output: 5 },
    { id: 'sonnet', label: 'Sonnet 4.6', input: 3, output: 15 },
    { id: 'opus', label: 'Opus 4.5', input: 5, output: 25 },
  ],
  openai: [
    { id: 'gpt-5', label: 'GPT-5', input: 0, output: 0, note: 'ตั้งราคาเองตามบัญชีจริง' },
    { id: 'gpt-4.1', label: 'GPT-4.1', input: 0, output: 0, note: 'ตั้งราคาเองตามบัญชีจริง' },
    { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini', input: 0, output: 0, note: 'ตั้งราคาเองตามบัญชีจริง' },
  ],
  google: [
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', input: 0, output: 0, note: 'ตั้งราคาเองตามบัญชีจริง' },
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', input: 0, output: 0, note: 'ตั้งราคาเองตามบัญชีจริง' },
  ],
  meta: [
    { id: 'llama-4-scout', label: 'Llama 4 Scout', input: 0, output: 0, note: 'ต้นทุนขึ้นกับ hosting/provider ที่ใช้' },
    { id: 'llama-3.1-70b', label: 'Llama 3.1 70B Instruct', input: 0, output: 0, note: 'ต้นทุนขึ้นกับ hosting/provider ที่ใช้' },
  ],
}

export function getDefaultModel(provider: ProviderType): string {
  return MODEL_CATALOG[provider][0]?.id || ''
}

export function getModelPricing(provider: ProviderType, modelId: string): ModelPricing | undefined {
  return MODEL_CATALOG[provider].find(model => model.id === modelId)
}

export function estimateTokens(text: string): number {
  if (!text) return 0
  const thaiChars = (text.match(/[\u0E00-\u0E7F]/g) || []).length
  const englishChars = text.length - thaiChars
  const thaiTokens = thaiChars / 1.5
  const englishTokens = englishChars / 4
  return Math.ceil(thaiTokens + englishTokens)
}

export function analyzePrompt(prompt: string): AnalysisResult {
  const lowerPrompt = prompt.toLowerCase()
  const warnings: string[] = []
  const suggestions: string[] = []

  const scores = { plan: 0, request: 0, example: 0, precise: 0, total: 0 }

  // Plan Score (25 points)
  const hasGoal = GOAL_KEYWORDS.some(keyword => lowerPrompt.includes(keyword))
  const hasContext = CONTEXT_KEYWORDS.some(keyword => lowerPrompt.includes(keyword))
  const hasConstraint = CONSTRAINT_KEYWORDS.some(keyword => lowerPrompt.includes(keyword))

  if (hasGoal) scores.plan += 10
  else suggestions.push('💡 เพิ่ม "เป้าหมาย:" ระบุสิ่งที่ต้องการชัดเจน')

  if (hasContext) scores.plan += 8
  else suggestions.push('💡 เพิ่ม "บริบท:" อธิบายว่าใช้ทำอะไร/ที่ไหน')

  if (hasConstraint) scores.plan += 7
  else suggestions.push('💡 เพิ่ม "ข้อจำกัด:" ระบุ format, ความยาว, หรือ style')

  // Request Score (25 points)
  const promptLength = prompt.length
  if (promptLength > 50) scores.request += 5
  if (promptLength > 100) scores.request += 5
  if (promptLength > 200) scores.request += 5

  const hasStructure = prompt.includes(':') || prompt.includes('-') || prompt.includes('•') || prompt.includes('\n')
  if (hasStructure) scores.request += 5

  const hasOutputFormat = OUTPUT_FORMAT_KEYWORDS.some(keyword => lowerPrompt.includes(keyword))
  if (hasOutputFormat) scores.request += 5
  else suggestions.push('💡 ระบุรูปแบบ output ที่ต้องการ (bullet, paragraph, table)')

  // Example Score (25 points)
  const hasExample = EXAMPLE_KEYWORDS.some(keyword => lowerPrompt.includes(keyword))
  if (hasExample) scores.example = 25
  else suggestions.push('💡 เพิ่มตัวอย่าง output ที่ต้องการ — ช่วยลด iteration ได้มาก!')

  // Precision Score (25 points)
  const vagueCount = VAGUE_KEYWORDS.filter(keyword => lowerPrompt.includes(keyword)).length
  scores.precise = Math.max(0, 25 - vagueCount * 8)
  if (vagueCount > 0) warnings.push('⚠️ มีคำคลุมเครือ — อาจทำให้ต้องถาม/แก้ซ้ำ')

  scores.total = scores.plan + scores.request + scores.example + scores.precise

  // Warnings
  if (promptLength < 30) warnings.push('⚠️ Prompt สั้นมาก — แทบจะต้อง iterate หลายรอบแน่นอน')
  else if (promptLength < 50) warnings.push('⚠️ Prompt ค่อนข้างสั้น — อาจต้อง iterate')
  if (promptLength > 3000) warnings.push('⚠️ Prompt ยาวมาก — พิจารณาแบ่งเป็นหลาย request')
  if (!hasGoal) warnings.push('⚠️ ไม่ระบุเป้าหมายชัดเจน')

  // Estimated iterations
  let estimatedIterations = 1
  if (scores.total < 40) estimatedIterations = 5
  else if (scores.total < 60) estimatedIterations = 4
  else if (scores.total < 75) estimatedIterations = 3
  else if (scores.total < 90) estimatedIterations = 2

  // Generate improved prompt
  const improvedPrompt = generateImprovedPrompt(prompt, { hasGoal, hasContext, hasConstraint, hasExample, hasOutputFormat })

  return { scores, warnings, suggestions, estimatedIterations, improvedPrompt }
}

function generateImprovedPrompt(
  original: string,
  analysis: { hasGoal: boolean; hasContext: boolean; hasConstraint: boolean; hasExample: boolean; hasOutputFormat: boolean }
): string | null {
  const parts: string[] = []

  // Only generate if prompt needs improvement
  if (analysis.hasGoal && analysis.hasContext && analysis.hasConstraint) {
    return null // Already good
  }

  // Try to extract existing content or add placeholders
  if (!analysis.hasGoal) {
    parts.push(`เป้าหมาย: ${extractOrPlaceholder(original)}`)
  }

  if (!analysis.hasContext) {
    parts.push('บริบท: [ระบุว่าใช้ที่ไหน/ทำไป ทำไม]')
  }

  if (!analysis.hasConstraint) {
    parts.push('ข้อจำกัด: [ระบุ format/ความยาว/style ที่ต้องการ]')
  }

  // Add original content
  parts.push(`\n${original}`)

  if (!analysis.hasExample) {
    parts.push('\nตัวอย่างที่ต้องการ: [ใส่ตัวอย่าง output ถ้ามี]')
  }

  if (!analysis.hasOutputFormat) {
    parts.push('\nตอบเป็น: [bullet points / paragraph / table / code]')
  }

  return parts.join('\n')
}

function extractOrPlaceholder(text: string): string {
  // Try to extract the main intent from the prompt
  const lines = text.split('\n').filter(line => line.trim())
  if (lines.length > 0) {
    const firstLine = lines[0].trim()
    if (firstLine.length < 100) return firstLine
    return firstLine.substring(0, 100) + '...'
  }
  return '[ระบุสิ่งที่ต้องการ]'
}

export interface RateConfig {
  inputRatePerMillion: number
  outputRatePerMillion: number
}

export function calculateCost(
  inputTokens: number,
  outputTokens: number,
  rates: RateConfig,
  options?: { caching?: boolean; batch?: boolean; requestCount?: number }
): {
  inputCost: number
  outputCost: number
  cachingSavings: number
  batchSavings: number
  totalCost: number
} {
  const requestCount = options?.requestCount || 1

  let inputCost = (inputTokens / 1_000_000) * rates.inputRatePerMillion
  let outputCost = (outputTokens / 1_000_000) * rates.outputRatePerMillion
  let cachingSavings = 0
  let batchSavings = 0

  if (options?.caching && inputTokens >= 1024) {
    cachingSavings = inputCost * 0.9 * (requestCount > 1 ? (requestCount - 1) / requestCount : 0.5)
  }

  if (options?.batch) {
    batchSavings = (inputCost + outputCost) * 0.5
  }

  const totalCost = (inputCost + outputCost - cachingSavings - batchSavings) * requestCount

  return {
    inputCost: inputCost * requestCount,
    outputCost: outputCost * requestCount,
    cachingSavings: cachingSavings * requestCount,
    batchSavings: batchSavings * requestCount,
    totalCost,
  }
}
