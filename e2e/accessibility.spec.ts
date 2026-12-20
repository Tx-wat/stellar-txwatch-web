import { test, expect, Page } from '@playwright/test'

const WALLET_PUBLIC_KEY = 'GBWM52EWEYI4QEQRBPF7F5XF7K4Y7WTYL74S2Q4EZFHRQPG2J23P276K'

async function connectWallet(page: Page) {
  await page.addInitScript((pubKey) => {
    window.freighter = {
      isConnected: async () => true,
      getPublicKey: async () => pubKey,
      getNetwork: async () => 'TESTNET',
    }
  }, WALLET_PUBLIC_KEY)
}

/** Tabs through the page and returns, for each stop, whether a focus ring is rendered. */
async function tabThroughAndCollectRings(page: Page, maxStops = 60) {
  const stops: { tag: string; label: string; ring: boolean }[] = []
  for (let i = 0; i < maxStops; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      const style = getComputedStyle(el)
      const ring = style.boxShadow !== 'none' || style.outlineStyle !== 'none'
      return {
        tag: el.tagName.toLowerCase(),
        label: el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? '',
        ring,
      }
    })
    if (!stop) break
    stops.push(stop)
  }
  return stops
}

test.describe('keyboard navigation (#755)', () => {
  test('add-contract flow: every focusable control shows a focus ring', async ({ page }) => {
    await connectWallet(page)
    await page.goto('/contracts/new')
    const stops = await tabThroughAndCollectRings(page)
    expect(stops.length).toBeGreaterThan(3)
    const missing = stops.filter((s) => !s.ring)
    expect(missing, `controls without a visible focus indicator: ${JSON.stringify(missing)}`).toEqual([])
  })

  test('alerts flow: every focusable control shows a focus ring', async ({ page }) => {
    await page.goto('/alerts')
    const stops = await tabThroughAndCollectRings(page)
    const missing = stops.filter((s) => !s.ring)
    expect(missing, `controls without a visible focus indicator: ${JSON.stringify(missing)}`).toEqual([])
  })
})

test.describe('mobile hit areas (#757)', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true })

  test('icon-only controls have at least a 44x44 px hit area', async ({ page }) => {
    await page.goto('/dashboard')
    // The target is the element's box or its .hit-area::after overlay, whichever is larger.
    const undersized = await page.evaluate(() => {
      const results: { label: string; width: number; height: number }[] = []
      document.querySelectorAll<HTMLElement>('button.hit-area, a.hit-area').forEach((el) => {
        const rect = el.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) return
        const after = getComputedStyle(el, '::after')
        const width = Math.max(rect.width, parseFloat(after.width) || 0)
        const height = Math.max(rect.height, parseFloat(after.height) || 0)
        if (width < 44 || height < 44) {
          results.push({ label: el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '', width, height })
        }
      })
      return results
    })
    expect(undersized).toEqual([])
  })
})

test.describe('heading structure (#758)', () => {
  for (const route of ['/', '/dashboard', '/contracts', '/contracts/new', '/alerts', '/settings']) {
    test(`${route} has one h1 and no skipped heading levels`, async ({ page }) => {
      await page.goto(route)
      const levels = await page.evaluate(() =>
        Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((h) => Number(h.tagName[1]))
      )
      expect(levels.filter((l) => l === 1)).toHaveLength(1)
      for (let i = 1; i < levels.length; i++) {
        expect(levels[i]!, `heading #${i} jumps from h${levels[i - 1]} to h${levels[i]}`).toBeLessThanOrEqual(
          levels[i - 1]! + 1
        )
      }
    })
  }
})
