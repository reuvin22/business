import type { IncomeTotals } from '../../../api/types'
import { cx, ui } from '../../../styles'
import { formatMoney, formatNumber } from '../../../utils/format'

const SOURCE_LABELS: Record<string, string> = {
  CASH: 'Cash (selling app)',
  CARD: 'Card (selling app)',
  E_WALLET: 'E-wallet (selling app)',
  BANK_TRANSFER: 'Bank transfer (selling app)',
  WALK_IN: 'Walk-in sales recorded in Inventory',
  ORDER_PAID: 'Orders, paid',
  ORDER_UNPAID: 'Orders, not fully paid yet',
}

/** The totals of one period: how the income came in, then cost and profit. */
export default function IncomeSummary({ totals, currency }: { totals: IncomeTotals; currency: string }) {
  const money = (n: number) => formatMoney(n, currency)
  return (
    <dl className="flex flex-col text-[0.92rem]">
      {totals.sources.map((s) => (
        <Row key={s.source} label={SOURCE_LABELS[s.source] ?? s.source} value={money(s.amount)} />
      ))}
      <Row label="Total income" value={money(totals.revenue)} strong />
      <Row label="Cost of goods" value={money(totals.cost)} />
      <Row label="Profit" value={money(totals.profit)} strong negative={totals.profit < 0} />
      <Row label="Items sold" value={`${formatNumber(totals.salesCount)} lines, ${formatNumber(totals.unitsSold)} units`} />
    </dl>
  )
}

function Row({ label, value, strong, negative }: { label: string; value: string; strong?: boolean; negative?: boolean }) {
  return (
    <div className={cx('flex justify-between gap-4 border-b border-line py-2 last:border-b-0', strong && ui.strong)}>
      <dt>{label}</dt>
      <dd className={cx('text-right tabular-nums', negative && 'text-down')}>{value}</dd>
    </div>
  )
}
