import { useState } from 'react'
import type { Remittance } from '../../../api/types'
import { Modal, Table, Td, Th } from '../../../components/ui'
import { cx, ui } from '../../../styles'
import { formatDateTime, formatMoney } from '../../../utils/format'
import { periodText } from '../../../utils/remittance'
import IncomeSummary from './IncomeSummary'

/** The saved totals of every remitted period, newest first. */
export default function RemittanceHistory({ remittances, currency }: { remittances: Remittance[]; currency: string }) {
  const [open, setOpen] = useState<Remittance | null>(null)
  if (remittances.length === 0) return null
  const money = (n: number) => formatMoney(n, currency)

  return (
    <section className={ui.section}>
      <h2 className={ui.h2}>Remittance history</h2>
      <Table
        head={
          <>
            <Th>Period</Th>
            <Th num>Income</Th>
            <Th num>Cost of goods</Th>
            <Th num>Profit</Th>
            <Th>Remitted</Th>
            <Th>By</Th>
            <Th label="Actions" />
          </>
        }
      >
        {remittances.map((r) => (
          <tr key={r.id}>
            <Td strong>{periodText(r)}</Td>
            <Td num strong>{money(r.revenue)}</Td>
            <Td num>{money(r.cost)}</Td>
            <Td num className={r.profit < 0 ? 'text-down' : 'text-up'}>{money(r.profit)}</Td>
            <Td>{formatDateTime(r.createdAt)}</Td>
            <Td>{r.remittedByName || '—'}</Td>
            <Td actions>
              <button type="button" className={ui.link} onClick={() => setOpen(r)}>
                Details
              </button>
            </Td>
          </tr>
        ))}
      </Table>

      {open && (
        <Modal title="Remittance details" onClose={() => setOpen(null)}>
          <div className="flex flex-col gap-4 p-6 max-sm:p-4">
            <div>
              <h2 className={ui.h2}>{periodText(open)}</h2>
              <p className={ui.hint}>
                Remitted {formatDateTime(open.createdAt)}
                {open.remittedByName && ` by ${open.remittedByName}`}
              </p>
            </div>
            <IncomeSummary totals={open} currency={currency} />
            {open.note && <p className={cx(ui.hint, 'wrap-break-word')}>Note: {open.note}</p>}
            <div className={ui.formActions}>
              <button type="button" className={ui.btnGhost} onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
