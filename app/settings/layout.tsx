import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Settings',
  description: 'Manage your API key, explorer preference, and notification settings.',
}

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children
}
