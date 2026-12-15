import { useState } from 'react'
import { createRemittance, previewRemittance } from '../../../api/remittances'
import { useBusiness } from '../../../businessContext'
import { BusyButton, ErrorBox, Loading, Modal } from '../../../components/ui'
import { useBusy } from '../../../hooks/useBusy'
import { useLoad } from '../../../hooks/useLoad'
import { ui } from '../../../styles'
import { periodText } from '../../../utils/remittance'
import IncomeSummary from './IncomeSummary'

/** Shows the income since the last remittance. Confirming saves it, and the dashboard starts from 0. */
export default function RemitDialog({ onClose, onRemitted }: { onClose: () => void; onRemitted: () => void }) {
  const { business } = useBusiness()
  const { data: totals, error: loadError } = useLoad(() => previewRemittance(business.id), [business.id])
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [saving, run] = useBusy()

  async function remit() {
    if (!totals) return
    setError('')
    try {
      await createRemittance(business.id, { periodStart: totals.periodStart, periodEnd: totals.periodEnd, note })
      onRemitted()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const hasIncome = totals !== undefined && totals.salesCount > 0

  return (
    <Modal title="Remit income and start a new month" onClose={saving ? () => {} : onClose}>
      <div className="flex flex-col gap-4 p-6 max-sm:p-4">
        <div>
          <h2 className={ui.h2}>Remit income and start a new month</h2>
          {hasIncome && <p className={ui.hint}>{periodText(totals)}</p>}
        </div>

        {!totals ? (
          !loadError && <Loading text="Adding up the income…" />
        ) : !hasIncome ? (
          <p className="text-muted">There is no new income to remit.</p>
        ) : (
          <>
            <IncomeSummary totals={totals} currency={business.currency} />
            <label className={ui.label}>
              Note (optional)
              <input className={ui.input} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. December income, deposited to the bank" />
            </label>
            <p className={ui.alertWarn}>
              These totals are saved in the remittance history and the dashboard starts from 0 (the Annual charts keep every
              month). Your sales, receipts, and stock are kept. This cannot be undone.
            </p>
          </>
        )}

        <ErrorBox message={loadError || error} />
        <div className={ui.formActions}>
          <button type="button" className={ui.btnGhost} onClick={onClose} disabled={saving}>
            {hasIncome ? 'Cancel' : 'Close'}
          </button>
          {hasIncome && (
            <BusyButton className={ui.btnPrimary} busy={saving} busyLabel="Saving…" onClick={() => run(remit)}>
              Remit and start from 0
            </BusyButton>
          )}
        </div>
      </div>
    </Modal>
  )
}
