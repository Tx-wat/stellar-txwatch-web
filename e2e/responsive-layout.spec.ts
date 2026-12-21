import { test, expect } from '@playwright/test'

const CONTRACT = {
  id: 'c1',
  contract_id: 'CA3D5KRYMCMCZVACQ3YNMCXTREVRFW4SCPOQUELTRQD4Y3O7XR3LQGAS',
  label: 'Demo Contract',
  network: 'testnet',
  webhook_url: 'https://example.com/hook',
  created_at: Date.now(),
  updated_at: Date.now(),
  rules: [{ id: 'r1', type: 'AnyTransaction', enabled: true }],
  enabled: true,
}

const ALERT = {
  id: 'a1',
  contract_id: 'CA3D5KRYMCMCZVACQ3YNMCXTREVRFW4SCPOQUELTRQD4Y3O7XR3LQGAS',
  network: 'testnet',
  rule_triggered: 'AnyTransaction',
  transaction_hash: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef12',
  timestamp: Date.now(),
  delivery_status: 'delivered',
  delivery_ms: 120,
}

test.describe('responsive layouts', () => {
  test.use({ viewport: { width: 360, height: 800 } })

  test('alerts feed has no horizontal overflow at 360px', async ({ page }) => {
    await page.addInitScript(({ contract, alert }) => {
      localStorage.setItem('txwatch_contracts', JSON.stringify([contract]))
      localStorage.setItem('txwatch_alerts', JSON.stringify([alert]))
    }, { contract: CONTRACT, alert: ALERT })

    await page.goto('/alerts')
    await expect(page.getByText('Global Alert Feed')).toBeVisible()
    const overflow = await page.evaluate(() => {
      const el = document.documentElement
      return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }
    })
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)
  })

  test('contract detail webhook log has no horizontal overflow at 360px', async ({ page }) => {
    await page.addInitScript(({ contract, alert }) => {
      localStorage.setItem('txwatch_contracts', JSON.stringify([contract]))
      localStorage.setItem('txwatch_alerts', JSON.stringify([alert]))
    }, { contract: CONTRACT, alert: ALERT })

    await page.goto('/contracts/c1')
    await expect(page.getByText('Demo Contract')).toBeVisible()
    const overflow = await page.evaluate(() => {
      const el = document.documentElement
      return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }
    })
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)
  })
})
