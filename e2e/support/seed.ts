import type { Page } from '@playwright/test'

const SEEDED_FLAG = '__e2e_seeded__'

/**
 * Seeds localStorage before the app's own scripts run, once per browser tab.
 *
 * `addInitScript` runs again on every navigation, including reloads, so seeding
 * unconditionally would overwrite whatever the page saved. A sessionStorage
 * flag, which survives reloads in the same tab, makes the seed happen only once
 * so a "reload and check it stuck" step sees the app's state, not the seed.
 *
 * Strings are stored as they are (an API key is stored raw); anything else is
 * stored as JSON, which is how the app stores contracts, alerts and settings.
 */
export async function seedStorage(page: Page, entries: Record<string, unknown>) {
  await page.addInitScript(
    ({ entries: data, flag }) => {
      if (window.sessionStorage.getItem(flag)) return
      window.sessionStorage.setItem(flag, '1')
      for (const [key, value] of Object.entries(data)) {
        window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
      }
    },
    { entries, flag: SEEDED_FLAG },
  )
}

/** Reads a localStorage value from the page. */
export function readStorage(page: Page, key: string) {
  return page.evaluate((k) => window.localStorage.getItem(k), key)
}
