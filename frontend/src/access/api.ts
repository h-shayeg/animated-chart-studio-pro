import { sendJson } from '../api'

export interface Feature {
  code: string
  name_en: string
  name_fa: string
}

export interface Price {
  id: string
  period_days: number
  // In the smallest unit of the currency: rials for IRR.
  amount: number
  currency: string
}

export interface Plan {
  code: string
  name_en: string
  name_fa: string
  features: string[]
  prices: Price[]
  max_projects: number | null
  max_storage_mb: number | null
}

export interface PlanCatalog {
  plans: Plan[]
  features: Feature[]
  // Whether buying is open: the card for transfers is set on the server.
  payments_open: boolean
  // For how many days after a purchase its whole price is refunded on request.
  refund_days: number
}

export interface Access {
  plan: Pick<Plan, 'code' | 'name_en' | 'name_fa'> | null
  ends_at: string | null
  features: string[]
}

export const accessApi = {
  plans: () => sendJson<PlanCatalog>('GET', '/api/v1/plans'),
  access: () => sendJson<Access>('GET', '/api/v1/access'),
}

// The name of a plan or a feature in the language of the page.
export function localName(item: { name_en: string; name_fa: string }, language: string): string {
  return language === 'fa' ? item.name_fa : item.name_en
}
