import type { Metadata } from 'next'
import './globals.css'
import Link from 'next/link'
import FreighterConnect from '@/components/FreighterConnect'
import WalletStatusBadge from '@/components/WalletStatusBadge'
import MobileNav from '@/components/MobileNav'
import WebVitals from '@/components/WebVitals'
import ThemeProvider from '@/components/ThemeProvider'
import ThemeToggle from '@/components/ThemeToggle'
import { StorageProvider } from '@/lib/StorageContext'
import { ToastProvider } from '@/components/ToastProvider'
import { StorageErrorBridge } from '@/components/StorageErrorBridge'
import { TimezoneProvider } from '@/components/TimezoneProvider'
import ThemeProvider from '@/components/ThemeProvider'
import ThemeToggle from '@/components/ThemeToggle'
import OnboardingTour from '@/components/OnboardingTour'
import HeaderSyncStatus from '@/components/HeaderSyncStatus'
import ConnectivityIndicator from '@/components/ConnectivityIndicator'
import NewContractShortcut from '@/components/NewContractShortcut'
import ThemeProvider from '@/components/ThemeProvider'
import ThemeToggle from '@/components/ThemeToggle'

export const metadata: Metadata = {
  title: {
    default: 'TxWatch',
    template: '%s · TxWatch',
  },
  description: 'Real-time monitoring and alerts for Soroban smart contracts',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    /*
     * class="dark" is only the server-rendered fallback. The inline script in
     * <head> runs before first paint and replaces it with the stored override,
     * else the system preference, so there is no flash of the wrong theme.
     * suppressHydrationWarning is needed because that script changes the
     * <html> class (and sets the colour-scheme meta) before React hydrates.
     */
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="dark" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 transition-colors duration-200">
        <ThemeProvider>
          <WebVitals />
          <NewContractShortcut />
          <ToastProvider>
            <TimezoneProvider>
              <StorageProvider>
                <header className="no-print border-b border-zinc-800 bg-zinc-950/80 backdrop-blur-sm sticky top-0 z-50">
                  <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
                    <Link href="/" className="flex items-center gap-2 font-bold text-lg tracking-tight">
                      <span className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center text-white text-xs font-black">
                        TX
                      </span>
                      <span className="text-zinc-100">TxWatch</span>
                    </Link>

                    <nav className="hidden sm:flex items-center gap-6 text-sm text-zinc-600 dark:text-zinc-400">
                      <Link href="/dashboard" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">Dashboard</Link>
                      <Link href="/contracts" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">Contracts</Link>
                      <Link href="/contracts/compare" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">Compare</Link>
                      <Link href="/settings" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">Settings</Link>
                      <a
                        href="https://github.com/Tx-wat"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                      >
                        GitHub
                      </a>
                    </nav>

                    <div className="flex items-center gap-3">
                      <ThemeToggle />
                      <ConnectivityIndicator />
                      <HeaderSyncStatus />
                      <WalletStatusBadge />
                      <FreighterConnect />
                    </div>
                    <MobileNav />
                  </div>
                </header>

                <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
                  {children}
                </main>

                <OnboardingTour />
              </StorageProvider>
            </TimezoneProvider>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
