import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Contracts',
  description: 'All Soroban contracts you are watching, with their alert rule counts and status.',
}

export default function ContractsLayout({ children }: { children: React.ReactNode }) {
  return children
}
