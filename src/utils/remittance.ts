import type { IncomeTotals } from '../api/types'

export const dayText = (ms: number) => new Date(ms).toLocaleDateString(undefined, { dateStyle: 'medium' })

/** "Dec 1, 2026 – Dec 31, 2026". The first period has no start, so it begins at its first sale. */
export function periodText(totals: IncomeTotals) {
  const start = dayText(totals.periodStart || totals.firstSaleAt || totals.periodEnd)
  const end = dayText(totals.periodEnd)
  return start === end ? start : `${start} – ${end}`
}
