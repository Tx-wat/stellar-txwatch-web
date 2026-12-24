import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Alerts',
  description: 'Global feed of fired alerts across every watched contract.',
}

export default function AlertsLayout({ children }: { children: React.ReactNode }) {
  return children
}
