import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Add Contract',
  description: 'Register a new Soroban contract to watch and configure its alert rules.',
}

export default function NewContractLayout({ children }: { children: React.ReactNode }) {
  return children
}
