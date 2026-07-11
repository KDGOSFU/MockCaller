export type DiscouragingWordsCount = { word: string; count: number }

export type DiscouragingWordsAnalysis = {
  totalCount: number
  rate: number // per minute
  topWords: DiscouragingWordsCount[]
}

// Multi-word phrases first so they're stripped before their substrings
// would otherwise get (mis)counted separately.
const DISCOURAGING_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: 'you know',  regex: /\byou know\b/gi },
  { label: 'kind of',   regex: /\bkind of\b/gi },
  { label: 'um',        regex: /\bumm?\b/gi },
  { label: 'uh',        regex: /\buhh?\b/gi },
  { label: 'like',      regex: /\blike\b/gi },
  { label: 'basically', regex: /\bbasically\b/gi },
  { label: 'payment',   regex: /\bpayment\b/gi },
  { label: 'damn',      regex: /\bdamn\b/gi },
]

export function analyzeDiscouragingWords(repText: string, callDurationSec: number): DiscouragingWordsAnalysis {
  const counts: Record<string, number> = {}
  let workingText = repText

  for (const { label, regex } of DISCOURAGING_PATTERNS) {
    const matches = workingText.match(regex)
    const count = matches ? matches.length : 0
    if (count > 0) {
      counts[label] = count
      workingText = workingText.replace(regex, ' ') // avoid double counting substrings
    }
  }

  const totalCount = Object.values(counts).reduce((sum, c) => sum + c, 0)
  const minutes = Math.max(callDurationSec / 60, 1 / 60)
  const rate = Math.round((totalCount / minutes) * 10) / 10

  const topWords = Object.entries(counts)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)

  return { totalCount, rate, topWords }
}