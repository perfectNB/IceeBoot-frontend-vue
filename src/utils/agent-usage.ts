import { getLocale } from '@/locales'
import type { UsageRow } from '@/api/agentConsole'

export const totalTokens = (row: UsageRow) => row.inputTokens + row.outputTokens
const formats = (locale: string) => ({
  whole: new Intl.NumberFormat(locale),
  compact: new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }),
  money: new Intl.NumberFormat(locale, { style: 'currency', currency: 'CNY', maximumFractionDigits: 8 }),
})
const localized = { en: formats('en'), 'zh-CN': formats('zh-CN') }
export const numberText = (value: number | null) => value == null ? '—' : localized[getLocale()].whole.format(value)
export const shortNumber = (value: number) => localized[getLocale()].compact.format(value)
export const costText = (value: number | null) => value == null
  ? (getLocale() === 'en' ? 'Unpriced' : '未计价')
  : localized[getLocale()].money.format(value)

export function sumUsage(rows: UsageRow[], label = ''): UsageRow {
  const sum: UsageRow = { label, provider: null, calls: 0, knownCalls: 0, pricedCalls: 0,
    inputTokens: 0, outputTokens: 0, cachedTokens: null, cacheWriteTokens: null, costCny: null }
  for (const row of rows) {
    sum.calls += row.calls
    sum.knownCalls += row.knownCalls
    sum.pricedCalls += row.pricedCalls
    sum.inputTokens += row.inputTokens
    sum.outputTokens += row.outputTokens
    for (const field of ['cachedTokens', 'cacheWriteTokens', 'costCny'] as const) {
      if (row[field] != null) sum[field] = (sum[field] ?? 0) + row[field]
    }
  }
  return sum
}

export function reportedTokens(row: UsageRow, value: number | null, compact = false) {
  if (value == null || (row.calls > 0 && row.knownCalls === 0)) return '—'
  return compact ? shortNumber(value) : numberText(value)
}
