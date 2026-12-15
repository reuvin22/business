import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { listInventory, listProducts, listSales } from '../../api/catalog'
import { listOrders } from '../../api/orders'
import { listRemittances } from '../../api/remittances'
import type { Order, Product, Remittance, Sale } from '../../api/types'
import { useBusiness } from '../../businessContext'
import { AreaChart, ColumnChart, SegmentedToggle, type Point } from '../../components/charts'
import { ExpenseIcon, MarginIcon, ProfitIcon, RevenueIcon, SalesIcon } from '../../components/icons'
import { ErrorBox, Loading } from '../../components/ui'
import { useLoad } from '../../hooks/useLoad'
import { formatMoney, todayText } from '../../utils/format'
import { dayText } from '../../utils/remittance'
import { cx, ui } from '../../styles'
import RemitDialog from './remittances/RemitDialog'
import RemittanceHistory from './remittances/RemittanceHistory'

type Period = 'daily' | 'weekly' | 'monthly' | 'annual'
const PERIODS: { value: Period; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual' },
]
// Every how many bars a label is shown under the chart
const LABEL_EVERY: Record<Period, number> = { daily: 3, weekly: 1, monthly: 5, annual: 1 }
// What one bar stands for
const PER: Record<Period, string> = { daily: 'Hour', weekly: 'Day', monthly: 'Day', annual: 'Month' }

type Money = 'revenue' | 'profit'
const MONEY_CHARTS: { value: Money; label: string }[] = [
  { value: 'revenue', label: 'Revenue' },
  { value: 'profit', label: 'Profit' },
]

// Orders in these statuses count as sold (same as SOLD_STATUSES in the backend's remittance_controller.py)
const SOLD_STATUSES = ['CONFIRMED', 'SHIPPED', 'DELIVERED', 'COMPLETED']

/** One sold line, from a walk-in sale or from an order. */
type Entry = {
  id: string
  createdAt: number
  countedAt: number // decides which remittance it belongs to: when it was recorded, or the order confirmed
  date: string // YYYY-MM-DD
  productId: string
  productName: string
  quantity: number
  unitPrice: number
  unitCost: number | null
  source: 'Walk-in' | 'Order'
}

function toEntries(sales: Sale[], orders: Order[], products: Product[]): Entry[] {
  const costOf = (productId: string) => products.find((p) => p.id === productId)?.costPrice ?? null
  const fromSales = sales.map((s) => ({ ...s, countedAt: s.createdAt, source: 'Walk-in' as const }))
  const fromOrders = orders
    .filter((o) => SOLD_STATUSES.includes(o.orderStatus))
    .flatMap((o) =>
      o.items.map((item, i) => ({
        id: `${o.id}-${i}`,
        createdAt: o.orderedAt,
        countedAt: o.confirmedAt ?? o.orderedAt,
        date: todayText(new Date(o.orderedAt)),
        productId: item.productId,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        unitCost: costOf(item.productId),
        source: 'Order' as const,
      })),
    )
  return [...fromSales, ...fromOrders]
}

/** The last `n` calendar days ending today (oldest first). */
function lastDays(n: number) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(today)
    d.setDate(today.getDate() - (n - 1 - i))
    return d
  })
}

/** The last 12 months ending this month (oldest first), as the first day of each. */
function lastMonths(n: number) {
  const now = new Date()
  return Array.from({ length: n }, (_, i) => new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1))
}

const monthKey = (d: Date) => todayText(d).slice(0, 7) // YYYY-MM

/** One bar of a chart: its labels and which sold lines fall in it. */
type Bucket = { label: string; tipLabel: string; has: (e: Entry) => boolean }

/**
 * The bars of a chart for a period:
 *   daily: today, hour by hour; weekly: the last 7 days; monthly: the last 30 days; annual: the last 12 months.
 */
function bucketsFor(period: Period): Bucket[] {
  if (period === 'daily') {
    const today = todayText(new Date())
    return Array.from({ length: 24 }, (_, hour) => {
      const at = new Date()
      at.setHours(hour, 0, 0, 0)
      const label = at.toLocaleTimeString(undefined, { hour: 'numeric' })
      return {
        label,
        tipLabel: `${label} – ${new Date(at.getTime() + 3_600_000).toLocaleTimeString(undefined, { hour: 'numeric' })}`,
        has: (e) => e.date === today && new Date(e.createdAt).getHours() === hour,
      }
    })
  }
  if (period === 'annual') {
    return lastMonths(12).map((d) => ({
      label: d.toLocaleDateString(undefined, { month: 'short' }),
      tipLabel: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      has: (e) => e.date.startsWith(monthKey(d)),
    }))
  }
  return lastDays(period === 'weekly' ? 7 : 30).map((d) => ({
    label: period === 'weekly' ? d.toLocaleDateString(undefined, { weekday: 'short' }) : String(d.getDate()),
    tipLabel: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' }),
    has: (e) => e.date === todayText(d),
  }))
}

const revenueOf = (e: Entry) => e.quantity * e.unitPrice
const costOf = (e: Entry) => e.quantity * (e.unitCost ?? 0)
/** What the business earned on this line: selling price minus what the goods cost it. */
const profitOf = (e: Entry) => revenueOf(e) - costOf(e)

function totals(entries: Entry[]) {
  const revenue = entries.reduce((t, e) => t + revenueOf(e), 0)
  const expense = entries.reduce((t, e) => t + costOf(e), 0)
  const profit = revenue - expense
  return {
    revenue,
    expense,
    profit,
    count: entries.length,
    margin: revenue > 0 ? (profit / revenue) * 100 : null,
    // Lines whose product has no cost price: their whole price counts as profit
    withoutCost: entries.filter((e) => e.unitCost === null).length,
  }
}

export default function BusinessDashboard() {
  const { business, role } = useBusiness()
  const base = `/business/${business.id}`
  const currency = business.currency
  const { data, error, reload } = useLoad(
    () =>
      Promise.all([
        listSales(business.id),
        listOrders(business.id, 'selling'),
        listProducts(business.id),
        listInventory(business.id),
        listRemittances(business.id),
      ]).then(([sales, orders, products, inventory, remittances]) => ({ sales, orders, products, inventory, remittances })),
    [business.id],
  )

  const [remitting, setRemitting] = useState(false)
  const [barPeriod, setBarPeriod] = useState<Period>('weekly')
  const [linePeriod, setLinePeriod] = useState<Period>('weekly')
  const [lineMoney, setLineMoney] = useState<Money>('revenue')
  const [popularPeriod, setPopularPeriod] = useState<Period>('weekly')

  if (!data) return <div className={ui.page}>{error ? <ErrorBox message={error} /> : <Loading />}</div>

  // Only what was sold since the last remittance counts; earlier periods are in the remittance history
  const lastRemittance = data.remittances.at(0)
  const allEntries = toEntries(data.sales, data.orders, data.products)
  const entries = allEntries.filter((e) => e.countedAt > (lastRemittance?.periodEnd ?? 0))
  // The annual view is the record of every month, so it keeps what was already remitted
  const entriesFor = (period: Period) => (period === 'annual' ? allEntries : entries)
  const canRemit = role.role === 'OWNER' || role.role === 'ADMIN'
  const pendingOrders = data.orders.filter((o) => o.orderStatus === 'PENDING').length
  const lowStock = data.inventory.filter((i) => i.stockStatus !== 'IN_STOCK').length
  const money = (n: number, decimals = 0) => formatMoney(n, currency, decimals)

  // KPIs: everything since the last remittance, next to what that remittance was
  const cur = totals(entries)
  const since = lastRemittance ? `Since ${dayText(lastRemittance.periodEnd)}` : 'All income so far'
  const last = (value: (r: Remittance) => string) => (lastRemittance ? `Last remittance: ${value(lastRemittance)}` : '')

  const seriesFor = (period: Period, value: (bucketEntries: Entry[]) => number): Point[] =>
    bucketsFor(period).map(({ label, tipLabel, has }) => ({ label, tipLabel, value: value(entriesFor(period).filter(has)) }))
  /** Every sold line in the period (today, the last 7 or 30 days, or the last 12 months) */
  const inPeriod = (period: Period) => {
    const buckets = bucketsFor(period)
    return entriesFor(period).filter((e) => buckets.some((b) => b.has(e)))
  }

  const unitsSeries = seriesFor(barPeriod, (es) => es.reduce((t, e) => t + e.quantity, 0))
  const moneySeries = seriesFor(linePeriod, (es) => es.reduce((t, e) => t + (lineMoney === 'profit' ? profitOf(e) : revenueOf(e)), 0))

  // Most popular products in the chosen period
  const popularMap = new Map<string, { name: string; units: number; revenue: number; profit: number; lastPrice: number }>()
  for (const e of inPeriod(popularPeriod)) {
    const row = popularMap.get(e.productId) ?? { name: e.productName, units: 0, revenue: 0, profit: 0, lastPrice: e.unitPrice }
    row.units += e.quantity
    row.revenue += revenueOf(e)
    row.profit += profitOf(e)
    popularMap.set(e.productId, row)
  }
  const popular = [...popularMap.entries()]
    .map(([id, row]) => ({ id, ...row }))
    .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
    .slice(0, 5)

  const recent = [...entries].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5)
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  const labelEvery = (p: Period) => LABEL_EVERY[p]

  return (
    <div className={ui.page}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={cx(ui.h1, 'mb-0 text-[1.75rem]')}>Dashboard</h1>
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="text-[0.85rem] text-muted">{today}</span>
          {canRemit && (
            <button type="button" className={ui.btnPrimary} onClick={() => setRemitting(true)}>
              Remit &amp; start new month
            </button>
          )}
        </div>
      </div>

      {remitting && (
        <RemitDialog
          onClose={() => setRemitting(false)}
          onRemitted={() => {
            setRemitting(false)
            void reload()
          }}
        />
      )}

      {(pendingOrders > 0 || lowStock > 0) && (
        <div className="flex flex-wrap gap-3">
          {pendingOrders > 0 && (
            <Link to={`${base}/orders`} className="rounded-lg bg-info-soft px-4 py-3 text-[0.9rem] text-info no-underline hover:underline">
              <strong>{pendingOrders}</strong> new order{pendingOrders > 1 && 's'} waiting for you
            </Link>
          )}
          {lowStock > 0 && (
            <Link to={`${base}/inventory`} className="rounded-lg bg-warn-soft px-4 py-3 text-[0.9rem] text-warn no-underline hover:underline">
              <strong>{lowStock}</strong> stock record{lowStock > 1 && 's'} low or out of stock
            </Link>
          )}
        </div>
      )}

      {entries.length === 0 && (
        <div className="rounded-lg border border-dashed border-line bg-surface px-4 py-3 text-[0.9rem] [&_a]:font-bold [&_a]:text-accent">
          {lastRemittance ? `No sales since the last remittance (${dayText(lastRemittance.periodEnd)}).` : 'No sales yet.'} Record walk-in sales on the <Link to={`${base}/inventory?tab=sales`}>Inventory</Link> page, or get
          orders from other businesses by adding public products with prices on the <Link to={`${base}/products`}>Products</Link> page.
        </div>
      )}

      {/* As many cards per row as fit (all 5 on a laptop), at least 210px wide each */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-4.5">
        <Kpi title="Total Revenue" icon={<RevenueIcon />} value={money(cur.revenue)} since={since} last={last((r) => money(r.revenue))} />
        <Kpi
          title="Profit Earned"
          icon={<ProfitIcon />}
          value={money(cur.profit)}
          since={since}
          last={last((r) => money(r.profit))}
          negative={cur.profit < 0}
        />
        <Kpi title="Cost of Goods" icon={<ExpenseIcon />} value={money(cur.expense)} since={since} last={last((r) => money(r.cost))} />
        <Kpi
          title="Items Sold (lines)"
          icon={<SalesIcon />}
          value={cur.count.toLocaleString()}
          since={since}
          last={last((r) => r.salesCount.toLocaleString())}
        />
        <Kpi
          title="Profit Margin"
          icon={<MarginIcon />}
          value={marginText(cur.margin)}
          since={since}
          last={last((r) => marginText(r.revenue > 0 ? (r.profit / r.revenue) * 100 : null))}
        />
      </div>
      {cur.withoutCost > 0 && (
        <p className="-mt-2 text-[0.85rem] text-muted [&_a]:font-semibold [&_a]:text-accent">
          {cur.withoutCost} sold item{cur.withoutCost > 1 && 's'} had no cost price, so their full price counts as profit.
          Add cost prices on the <Link to={`${base}/products`}>Products</Link> page for exact profit.
        </p>
      )}

      <div className="grid grid-cols-2 items-start gap-4.5 max-lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4.5">
          <section className={PANEL}>
            <div className={PANEL_HEAD}>
              <h2 className={ui.h2}>Recent Sales</h2>
              <Link to={`${base}/orders`} className="text-[0.9rem] font-medium text-heading no-underline hover:underline">
                View orders
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="py-6 text-center text-[0.9rem] text-muted">No sales yet.</p>
            ) : (
              <ul className="flex flex-col">
                {recent.map((e) => (
                  <li key={e.id} className="grid grid-cols-[30px_minmax(0,1.6fr)_auto_auto_auto_auto] items-center gap-3.5 py-2.75 text-[0.92rem] max-sm:grid-cols-[30px_minmax(0,1fr)_auto]">
                    <span className={ui.avatar}>{e.productName.charAt(0).toUpperCase()}</span>
                    <span className="truncate font-medium text-heading">{e.productName}</span>
                    <span className="whitespace-nowrap text-muted tabular-nums max-sm:hidden">{new Date(`${e.date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    <span className="whitespace-nowrap text-muted tabular-nums max-sm:hidden">{e.quantity} pcs</span>
                    <span className="font-medium text-up max-sm:hidden">{e.source}</span>
                    <span className="text-right font-semibold whitespace-nowrap text-heading tabular-nums">{money(revenueOf(e), 2)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={PANEL}>
            <div className={PANEL_HEAD}>
              <h2 className={ui.h2}>Units Sold Per {PER[barPeriod]}</h2>
              <SegmentedToggle options={PERIODS} value={barPeriod} onChange={setBarPeriod} />
            </div>
            <ColumnChart data={unitsSeries} height={300} labelEvery={labelEvery(barPeriod)} format={(n) => `${n} units`} />
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-4.5">
          <section className={PANEL}>
            <div className={PANEL_HEAD}>
              <h2 className={ui.h2}>
                {lineMoney === 'profit' ? 'Profit' : 'Revenue'} ({currency})
              </h2>
              <div className="flex flex-wrap gap-2">
                <SegmentedToggle options={MONEY_CHARTS} value={lineMoney} onChange={setLineMoney} />
                <SegmentedToggle options={PERIODS} value={linePeriod} onChange={setLinePeriod} />
              </div>
            </div>
            <AreaChart data={moneySeries} height={300} labelEvery={labelEvery(linePeriod)} format={(n) => money(n, 2)} />
          </section>

          <section className={PANEL}>
            <div className={PANEL_HEAD}>
              <h2 className={ui.h2}>Most Popular Products</h2>
              <SegmentedToggle options={PERIODS} value={popularPeriod} onChange={setPopularPeriod} />
            </div>
            {popular.length === 0 ? (
              <p className="py-6 text-center text-[0.9rem] text-muted">No sales in this period.</p>
            ) : (
              <table className="w-full table-fixed border-collapse text-[0.92rem]">
                <thead>
                  <tr>
                    <th className={cx(POP_TH, 'w-2/5 max-sm:w-auto')}>Product Name</th>
                    <th className={cx(POP_TH, ui.num, 'max-sm:hidden')}>Price</th>
                    <th className={cx(POP_TH, ui.num)}>Sold</th>
                    <th className={cx(POP_TH, ui.num)}>Revenue</th>
                    <th className={cx(POP_TH, ui.num)}>Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {popular.map((p) => (
                    <tr key={p.id}>
                      <td className={POP_TD}>
                        <span className="flex min-w-0 items-center gap-3 font-medium">
                          <span className={ui.avatar}>{p.name.charAt(0).toUpperCase()}</span>
                          <span className="truncate">{p.name}</span>
                        </span>
                      </td>
                      <td className={cx(POP_TD, ui.num, 'text-muted max-sm:hidden')}>{money(p.lastPrice, 2)}</td>
                      <td className={cx(POP_TD, ui.num, 'text-muted')}>{p.units}</td>
                      <td className={cx(POP_TD, ui.num)}>{money(p.revenue, 2)}</td>
                      <td className={cx(POP_TD, ui.num, p.profit < 0 ? 'text-down' : 'text-up')}>{money(p.profit, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>

      <RemittanceHistory remittances={data.remittances} currency={currency} />
    </div>
  )
}

// Dashboard panels: white boxes with a title row
const PANEL = 'min-w-0 rounded-lg bg-surface px-6 py-5.5 max-md:px-4 max-md:py-4.5'
const PANEL_HEAD = 'mb-4.5 flex flex-wrap items-center justify-between gap-3'
const POP_TH = 'pb-2.5 text-left text-[0.78rem] font-medium text-muted'
const POP_TD = 'py-2.25 text-heading'

const marginText = (margin: number | null) => (margin === null ? '—' : `${margin.toFixed(0)} %`)

function Kpi({
  title,
  icon,
  value,
  since,
  last,
  negative = false,
}: {
  title: string
  icon: ReactNode
  value: string
  /** The period the value covers */
  since: string
  /** The same number in the last remittance ('' = there is none yet) */
  last: string
  /** Show the value in red (e.g. a loss) */
  negative?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-lg bg-surface px-6 pt-5.5 pb-4.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[0.95rem]">{title}</span>
        <span className="grid size-9.5 shrink-0 place-items-center rounded-full bg-chip text-accent">{icon}</span>
      </div>
      <span className={cx('text-[1.85rem] leading-tight font-bold tracking-tight wrap-break-word', negative ? 'text-down' : 'text-heading')}>
        {value}
      </span>
      <div className="-mt-2 flex flex-col gap-0.5 text-[0.75rem] text-muted">
        <span>{since}</span>
        {last && <span>{last}</span>}
      </div>
    </div>
  )
}
