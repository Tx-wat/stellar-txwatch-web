'use client'

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { LIGHT_SCHEME_QUERY, THEME_STORAGE_KEY, isTheme, type Theme } from '@/lib/themeScript'

export type { Theme }

/** `system` means no explicit override: follow `prefers-color-scheme`. */
export type ThemePreference = Theme | 'system'

interface ThemeContextValue {
  /** The theme currently applied: the override if there is one, else the system theme. */
  theme: Theme
  /** `dark` / `light` when the user chose explicitly, `system` otherwise. */
  preference: ThemePreference
  /** Switches to the opposite of the applied theme and stores it as an explicit override. */
  toggleTheme: () => void
  /** Removes the stored override and goes back to following the system setting. */
  clearOverride: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}

function readOverride(): Theme | null {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(stored) ? stored : null
  } catch {
    return null
  }
}

function getSystemMedia(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia(LIGHT_SCHEME_QUERY) : null
}

function applyToDocument(theme: Theme) {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme

  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.setAttribute('name', 'color-scheme')
    document.head.appendChild(meta)
  }
  meta.setAttribute('content', theme)
}

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Dark-first default so the first client render matches the server HTML;
  // the inline script in <head> has already painted the right theme, and the
  // mount effect below brings React state in line with it.
  const [override, setOverride] = useState<Theme | null>(null)
  const [system, setSystem] = useState<Theme>('dark')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setOverride(readOverride())
    const media = getSystemMedia()
    setSystem(media?.matches ? 'light' : 'dark')
    setMounted(true)

    if (!media) return
    const onChange = (event: MediaQueryListEvent) => setSystem(event.matches ? 'light' : 'dark')
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    }
    media.addListener?.(onChange)
    return () => media.removeListener?.(onChange)
  }, [])

  const theme: Theme = override ?? system

  // Keep <html> (class, colour-scheme) and the colour-scheme meta in step with
  // the applied theme. Nothing is written to localStorage here: only an
  // explicit toggle creates an override.
  useEffect(() => {
    if (!mounted) return
    applyToDocument(theme)
  }, [theme, mounted])

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setOverride(next)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      /* storage unavailable: the choice still applies for this session */
    }
  }, [theme])

  const clearOverride = useCallback(() => {
    setOverride(null)
    try {
      window.localStorage.removeItem(THEME_STORAGE_KEY)
    } catch {
      /* nothing to clear */
    }
  }, [])

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, preference: override ?? 'system', toggleTheme, clearOverride }),
    [theme, override, toggleTheme, clearOverride],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
