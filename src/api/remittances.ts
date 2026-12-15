import { get, post } from './client'
import type { IncomeTotals, Remittance } from './types'

const remittances = (businessId: string) => `/businesses/${businessId}/remittances`

/** Every remittance, newest first. */
export const listRemittances = (businessId: string) => get<Remittance[]>(remittances(businessId))
/** The income since the last remittance: what would be remitted now. Owner and admins only. */
export const previewRemittance = (businessId: string) =>
  get<IncomeTotals>(`${remittances(businessId)}/preview`, { fresh: true })
/** Saves the period from the preview, and starts counting from 0 again. */
export const createRemittance = (businessId: string, body: { periodStart: number; periodEnd: number; note: string }) =>
  post<Remittance>(remittances(businessId), body)
