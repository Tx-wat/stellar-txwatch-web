import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Dashboard',
  description: 'Overview of your watched Soroban contracts, recent alerts, and sync status.',
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return children
}
