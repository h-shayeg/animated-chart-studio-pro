import { useEffect, useState } from 'react'

import { sendJson } from '../api'

// Who sells the site, and the refund policy (GET /api/v1/site). Each is null until it is set on
// the server.
export interface Seller {
  name: string | null
  email: string | null
  phone: string | null
  address: string | null
}

export interface SiteInfo {
  seller: Seller
  refund_days: number
}

export const siteApi = {
  get: () => sendJson<SiteInfo>('GET', '/api/v1/site'),
}

export type SiteState = { kind: 'loading' } | { kind: 'ready'; site: SiteInfo } | { kind: 'failed' }

// Asked for by each page that shows the seller.
export function useSite(): SiteState {
  const [state, setState] = useState<SiteState>({ kind: 'loading' })
  useEffect(() => {
    let live = true
    siteApi.get().then(
      (site) => {
        if (live) setState({ kind: 'ready', site })
      },
      () => {
        if (live) setState({ kind: 'failed' })
      },
    )
    return () => {
      live = false
    }
  }, [])
  return state
}
