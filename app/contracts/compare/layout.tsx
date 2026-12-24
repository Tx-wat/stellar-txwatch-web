import type { Metadata } from 'next'

// `openGraph.url` is given as a path rather than an absolute URL: the app
// has no `metadataBase` configured anywhere (no canonical production URL is
// defined yet), and a relative value here is valid per Next's metadata API.
// Set `metadataBase` on the root layout once a public URL exists, and this
// will resolve against it automatically.
export const metadata: Metadata = {
  title: 'Compare Contracts',
  description: 'Side-by-side comparison of alert rules and activity across multiple watched contracts.',
  openGraph: {
    title: 'Compare Contracts · TxWatch',
    description: 'Side-by-side comparison of alert rules and activity across multiple watched contracts.',
    url: '/contracts/compare',
  },
}

export default function CompareContractsLayout({ children }: { children: React.ReactNode }) {
  return children
}
