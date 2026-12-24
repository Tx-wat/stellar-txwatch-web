'use client'

import { useTheme } from './ThemeProvider'

/**
 * Shown only while the user has an explicit theme override. Clicking it removes
 * the override so the app follows the system colour scheme again.
 */
export default function ThemeSystemButton() {
  const { preference, clearOverride } = useTheme()
  if (preference === 'system') return null

  return (
    <button
      type="button"
      onClick={clearOverride}
      aria-label="Use system theme"
      title="Use system theme"
      className="flex h-8 items-center justify-center rounded-lg border border-zinc-300 px-2 text-xs font-medium text-zinc-600 transition-colors hover:border-zinc-500 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
    >
      Auto
    </button>
  )
}
