import type { Metadata } from 'next'

// Contract data (label, network, rules) lives only in the browser's
// localStorage — there is no server-side store this layout could read from
// to generate a per-contract title/description via `generateMetadata`. The
// static shell below is what crawlers and link previews see; the real tab
// title is already kept in sync with the contract's label client-side via
// `document.title = ...` in page.tsx once the contract loads. If this data
// ever moves server-side, swap this for `generateMetadata({ params })`.
export const metadata: Metadata = {
  title: 'Contract',
  description: 'Alert rules, recent activity, and webhook delivery log for a watched Soroban contract.',
  openGraph: {
    title: 'Contract · TxWatch',
    description: 'Alert rules, recent activity, and webhook delivery log for a watched Soroban contract.',
  },
}

export default function ContractDetailLayout({ children }: { children: React.ReactNode }) {
  return children
}
