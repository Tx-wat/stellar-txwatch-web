// @vitest-environment jsdom
/**
 * ThemePreference.test.tsx
 *
 * Tri-state theme behaviour (issue #759): an explicit override beats the
 * system preference, the override is only stored on an explicit toggle,
 * clearing it returns to the system setting, and the <html> class and
 * <meta name="color-scheme"> always match the applied theme.
 */
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import ThemeProvider, { useTheme } from '@/components/ThemeProvider'
import ThemeToggle from '@/components/ThemeToggle'
import ThemeSystemButton from '@/components/ThemeSystemButton'
import { THEME_STORAGE_KEY, themeInitScript } from '@/lib/themeScript'

type ChangeListener = (event: { matches: boolean }) => void

/** A controllable `prefers-color-scheme` so tests can flip the system setting. */
function mockSystemScheme(initial: 'light' | 'dark') {
  let scheme = initial
  const listeners = new Set<ChangeListener>()
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      get matches() {
        return query.includes('light') ? scheme === 'light' : scheme === 'dark'
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, fn: ChangeListener) => listeners.add(fn),
      removeEventListener: (_: string, fn: ChangeListener) => listeners.delete(fn),
      addListener: (fn: ChangeListener) => listeners.add(fn),
      removeListener: (fn: ChangeListener) => listeners.delete(fn),
      dispatchEvent: () => false,
    }),
  })
  return {
    set(next: 'light' | 'dark') {
      scheme = next
      listeners.forEach((fn) => fn({ matches: next === 'light' }))
    },
    listenerCount: () => listeners.size,
  }
}

function Probe() {
  const { theme, preference } = useTheme()
  return <output data-testid="state">{`${theme}|${preference}`}</output>
}

async function renderApp() {
  await act(async () => {
    render(
      <ThemeProvider>
        <Probe />
        <ThemeToggle />
        <ThemeSystemButton />
      </ThemeProvider>,
    )
  })
}

const state = () => screen.getByTestId('state').textContent
const colorSchemeMeta = () =>
  document.head.querySelector('meta[name="color-scheme"]')?.getAttribute('content')

beforeEach(() => {
  localStorage.clear()
  document.documentElement.className = ''
  document.documentElement.style.colorScheme = ''
  document.head.querySelectorAll('meta[name="color-scheme"]').forEach((m) => m.remove())
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('theme resolution: explicit setting > system preference', () => {
  it('follows a light system setting when nothing is stored', async () => {
    mockSystemScheme('light')
    await renderApp()
    expect(state()).toBe('light|system')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('follows a dark system setting when nothing is stored', async () => {
    mockSystemScheme('dark')
    await renderApp()
    expect(state()).toBe('dark|system')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('defaults to dark when matchMedia is unavailable', async () => {
    Object.defineProperty(window, 'matchMedia', { writable: true, configurable: true, value: undefined })
    await renderApp()
    expect(state()).toBe('dark|system')
  })

  it('an explicit dark override beats a light system setting', async () => {
    mockSystemScheme('light')
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    await renderApp()
    expect(state()).toBe('dark|dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('an explicit light override beats a dark system setting', async () => {
    mockSystemScheme('dark')
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    await renderApp()
    expect(state()).toBe('light|light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('ignores an unrecognised stored value and follows the system', async () => {
    mockSystemScheme('light')
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia')
    await renderApp()
    expect(state()).toBe('light|system')
  })
})

describe('persistence', () => {
  it('does not write to localStorage just by mounting', async () => {
    mockSystemScheme('light')
    await renderApp()
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
  })

  it('stores an override only when the toggle is used', async () => {
    mockSystemScheme('light')
    await renderApp()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }))
    })
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(state()).toBe('dark|dark')
  })

  it('toggles relative to the applied (system) theme the first time', async () => {
    mockSystemScheme('dark')
    await renderApp()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /switch to light theme/i }))
    })
    expect(state()).toBe('light|light')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })
})

describe('clear override', () => {
  it('is not offered while following the system', async () => {
    mockSystemScheme('dark')
    await renderApp()
    expect(screen.queryByRole('button', { name: /use system theme/i })).toBeNull()
  })

  it('removes the stored override and returns to the system theme', async () => {
    mockSystemScheme('light')
    await renderApp()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }))
    })
    expect(state()).toBe('dark|dark')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /use system theme/i }))
    })
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
    expect(state()).toBe('light|system')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(screen.queryByRole('button', { name: /use system theme/i })).toBeNull()
  })
})

describe('system changes', () => {
  it('follows the system while there is no override', async () => {
    const system = mockSystemScheme('dark')
    await renderApp()
    await act(async () => system.set('light'))
    expect(state()).toBe('light|system')
    expect(colorSchemeMeta()).toBe('light')
  })

  it('ignores system changes while an override is set', async () => {
    const system = mockSystemScheme('dark')
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    await renderApp()
    await act(async () => system.set('light'))
    expect(state()).toBe('dark|dark')
  })

  it('stops listening when unmounted', async () => {
    const system = mockSystemScheme('dark')
    let unmount = () => {}
    await act(async () => {
      unmount = render(
        <ThemeProvider>
          <Probe />
        </ThemeProvider>,
      ).unmount
    })
    expect(system.listenerCount()).toBe(1)
    unmount()
    expect(system.listenerCount()).toBe(0)
  })
})

describe('color-scheme meta', () => {
  it.each([
    ['dark', 'dark'],
    ['light', 'light'],
  ] as const)('matches the applied theme (system %s)', async (scheme, expected) => {
    mockSystemScheme(scheme)
    await renderApp()
    expect(colorSchemeMeta()).toBe(expected)
    expect(document.documentElement.style.colorScheme).toBe(expected)
  })

  it('updates when the toggle changes the theme', async () => {
    mockSystemScheme('dark')
    await renderApp()
    expect(colorSchemeMeta()).toBe('dark')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /switch to light theme/i }))
    })
    expect(colorSchemeMeta()).toBe('light')
  })

  it('reuses an existing meta tag instead of adding a second one', async () => {
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'color-scheme')
    meta.setAttribute('content', 'dark')
    document.head.appendChild(meta)
    mockSystemScheme('light')
    await renderApp()
    expect(document.head.querySelectorAll('meta[name="color-scheme"]')).toHaveLength(1)
    expect(meta.getAttribute('content')).toBe('light')
  })
})

/**
 * The inline <head> script is what prevents the flash: it must have set the
 * class and meta before React (and therefore ThemeProvider) has run at all.
 * These tests execute it on its own, with no provider rendered.
 */
describe('pre-paint init script (no theme flash)', () => {
  function runInitScript() {
    // eslint-disable-next-line no-new-func
    new Function(themeInitScript)()
  }

  it('applies the system light theme before any React code runs', () => {
    mockSystemScheme('light')
    document.documentElement.classList.add('dark') // server-rendered fallback
    runInitScript()
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(colorSchemeMeta()).toBe('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  it('applies a stored dark override over a light system setting', () => {
    mockSystemScheme('light')
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    runInitScript()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(colorSchemeMeta()).toBe('dark')
  })

  it('applies a stored light override over a dark system setting', () => {
    mockSystemScheme('dark')
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    runInitScript()
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(colorSchemeMeta()).toBe('light')
  })

  it('falls back to dark without matchMedia or storage values', () => {
    Object.defineProperty(window, 'matchMedia', { writable: true, configurable: true, value: undefined })
    runInitScript()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(colorSchemeMeta()).toBe('dark')
  })

  it('does not throw when localStorage is unavailable', () => {
    mockSystemScheme('light')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(runInitScript).not.toThrow()
    expect(colorSchemeMeta()).toBe('light')
  })

  it('leaves the provider with nothing to change on mount (same result as the script)', async () => {
    mockSystemScheme('light')
    document.documentElement.classList.add('dark')
    runInitScript()
    const before = document.documentElement.className
    await renderApp()
    expect(document.documentElement.className).toBe(before)
    expect(colorSchemeMeta()).toBe('light')
  })
})
