import { test, expect, type Page } from '@playwright/test'
import { STORAGE_KEYS } from '../lib/storageKeys'
import { seedStorage } from './support/seed'

const CONTRACT_A = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC'
const CONTRACT_B = 'CA3D5KRYMCMCZVACQ3YNMCXTREVRFW4SCPOQUELTRQD4Y3O7XR3LQGAS'
const CONTRACT_C = 'CBQHNAXSI55GX2GN6D67GK7BHVPSLJUGZQEU7WJ5LKR5PNUCGLIMAO4K'

const HOUR = 60 * 60 * 1000
const BASE = Date.UTC(2026, 5, 15, 12, 0, 0)

const CONTRACTS = [
  {
    id: 'cmp-a',
    label: 'Alpha Token',
    contract_id: CONTRACT_A,
    network: 'testnet',
    rules: [{ type: 'AnyTransaction' }, { type: 'LargeTransfer', threshold_xlm: 5000 }],
    webhook_url: 'https://example.com/a',
    created_at: BASE - 30 * HOUR,
    updated_at: BASE - 30 * HOUR,
  },
  {
    id: 'cmp-b',
    label: 'Beta Pool',
    contract_id: CONTRACT_B,
    network: 'mainnet',
    rules: [{ type: 'AnyTransaction' }, { type: 'FunctionCalled', function_name: 'transfer' }],
    webhook_url: 'https://example.com/b',
    created_at: BASE - 20 * HOUR,
    updated_at: BASE - 20 * HOUR,
  },
  {
    id: 'cmp-c',
    label: 'Gamma Vault',
    contract_id: CONTRACT_C,
    network: 'testnet',
    rules: [],
    webhook_url: 'https://example.com/c',
    created_at: BASE - 10 * HOUR,
    updated_at: BASE - 10 * HOUR,
  },
]

function alert(prefix: string, contract: string, label: string, network: string, index: number, timestamp: number) {
  const hash = `${prefix}-${index}`
  return {
    id: `id-${hash}`,
    contract_id: contract,
    label,
    network,
    rule_triggered: 'AnyTransaction',
    transaction_hash: hash,
    timestamp,
    horizon_link: `https://horizon.stellar.org/transactions/${hash}`,
  }
}

/**
 * Twelve alerts each for Alpha Token and Beta Pool. The first two of Beta Pool
 * happen at the same moments as Alpha Token's, the other ten half an hour off,
 * so the shared timeline has 12 + 10 = 22 distinct timestamps, which is more
 * than the 480px viewport shows (22 rows of 48px).
 */
const ALPHA_ALERTS = Array.from({ length: 12 }, (_, i) =>
  alert('alpha', CONTRACT_A, 'Alpha Token', 'testnet', i, BASE - i * HOUR),
)
const BETA_ALERTS = Array.from({ length: 12 }, (_, i) =>
  alert('beta', CONTRACT_B, 'Beta Pool', 'mainnet', i, i < 2 ? BASE - i * HOUR : BASE - i * HOUR - HOUR / 2),
)
const SHARED_TIMESTAMPS = 22

async function seed(page: Page) {
  await seedStorage(page, {
    [STORAGE_KEYS.CONTRACTS]: CONTRACTS,
    [STORAGE_KEYS.ALERTS]: [...ALPHA_ALERTS, ...BETA_ALERTS],
  })
}

const selectA = (page: Page) => page.locator('#select-contract-a')
const selectB = (page: Page) => page.locator('#select-contract-b')
const columns = (page: Page) => page.getByTestId('compare-columns')
const scrollers = (page: Page) => columns(page).locator('[role="rowgroup"][style*="overflow-y"]')

/** Scrolls an element and waits until the browser has applied it. */
async function scrollTo(page: Page, index: number, top: number) {
  await scrollers(page).nth(index).evaluate((el, value) => {
    el.scrollTop = value
  }, top)
  await expect.poll(() => scrollers(page).nth(index).evaluate((el) => el.scrollTop)).toBe(top)
}

/** Lets scroll events and the page's requestAnimationFrame callbacks run. */
function settle(page: Page) {
  return page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))),
  )
}

const scrollTopOf = (page: Page, index: number) => scrollers(page).nth(index).evaluate((el) => el.scrollTop)

test.describe('Compare — choosing contracts', () => {
  test('starts with the first two contracts picked', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare')

    await expect(page.getByRole('heading', { level: 1, name: 'Compare Contracts' })).toBeVisible()
    await expect(selectA(page)).toHaveValue('cmp-a')
    await expect(selectB(page)).toHaveValue('cmp-b')
  })

  test('lists every contract in both pickers', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare')
    for (const picker of [selectA(page), selectB(page)]) {
      await expect(picker.locator('option')).toHaveText([
        'Select a contract...',
        /Alpha Token/,
        /Beta Pool/,
        /Gamma Vault/,
      ])
    }
  })

  test('picking a contract shows it and puts it in the address', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare')
    await expect(selectB(page)).toHaveValue('cmp-b')

    await selectB(page).selectOption('cmp-c')

    await expect(selectB(page)).toHaveValue('cmp-c')
    await expect(page).toHaveURL(/[?&]b=cmp-c/)
    await expect(page).toHaveURL(/[?&]a=cmp-a/)
    await expect(columns(page).getByRole('heading', { name: 'Gamma Vault' })).toBeVisible()
    await expect(page.getByText('0 alerts (Gamma Vault)')).toBeVisible()
  })

  test('picking for A leaves B alone', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')
    await selectA(page).selectOption('cmp-c')
    await expect(selectA(page)).toHaveValue('cmp-c')
    await expect(selectB(page)).toHaveValue('cmp-b')
    await expect(page).toHaveURL(/a=cmp-c/)
    await expect(page).toHaveURL(/b=cmp-b/)
  })

  test('opens with the contracts named in the address', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-c&b=cmp-a')
    await expect(selectA(page)).toHaveValue('cmp-c')
    await expect(selectB(page)).toHaveValue('cmp-a')
    await expect(columns(page).getByRole('heading', { name: 'Gamma Vault' })).toBeVisible()
    await expect(columns(page).getByRole('heading', { name: 'Alpha Token' })).toBeVisible()
  })

  test('Swap A / B trades the two contracts and the address', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')
    await expect(selectA(page)).toHaveValue('cmp-a')

    await page.getByRole('button', { name: 'Swap A / B' }).click()

    await expect(selectA(page)).toHaveValue('cmp-b')
    await expect(selectB(page)).toHaveValue('cmp-a')
    await expect(page).toHaveURL(/a=cmp-b/)
    await expect(page).toHaveURL(/b=cmp-a/)
    await expect(page.getByText('12 alerts (Beta Pool) vs 12 alerts (Alpha Token)')).toBeVisible()
  })
})

test.describe('Compare — summary panel', () => {
  test('shows the shared timeline and each contract’s alert count', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')

    await expect(page.getByText(new RegExp(`Shared timeline axis:\\s*${SHARED_TIMESTAMPS}\\s*unique timestamps`))).toBeVisible()
    await expect(page.getByText('12 alerts (Alpha Token) vs 12 alerts (Beta Pool)')).toBeVisible()
  })

  test('draws the alert count comparison', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')

    const chart = page.getByTestId('alert-count-chart')
    await expect(chart).toBeVisible()
    await expect(chart.locator('[aria-label="Alpha Token: 12 alerts"]')).toBeVisible()
    await expect(chart.locator('[aria-label="Beta Pool: 12 alerts"]')).toBeVisible()
  })

  test('lists the rules only one of the contracts has', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')

    await expect(page.getByTestId('rule-diff')).toBeVisible()
    // AnyTransaction is on both; each contract has one rule of its own.
    await expect(page.getByTestId('rule-only-a')).toHaveText(['LargeTransfer'])
    await expect(page.getByTestId('rule-only-b')).toHaveText(['FunctionCalled (transfer)'])
  })

  test('says "No unique rules" for a contract with nothing of its own', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-c&b=cmp-a')

    await expect(page.getByTestId('rule-only-a')).toHaveCount(0)
    await expect(page.getByTestId('rule-diff').getByText('No unique rules')).toHaveCount(1)
    await expect(page.getByTestId('rule-only-b')).toHaveText(['AnyTransaction', 'LargeTransfer'])
  })

  test('updates the summary when a different contract is picked', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')
    await expect(page.getByText('12 alerts (Alpha Token) vs 12 alerts (Beta Pool)')).toBeVisible()

    await selectB(page).selectOption('cmp-c')

    await expect(page.getByText('12 alerts (Alpha Token) vs 0 alerts (Gamma Vault)')).toBeVisible()
    await expect(page.getByText(/Shared timeline axis:\s*12\s*unique timestamps/)).toBeVisible()
  })
})

test.describe('Compare — synchronized scroll', () => {
  test('shows both alert histories side by side', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')
    await expect(scrollers(page)).toHaveCount(2)
  })

  test('scrolling A scrolls B to the same place, and the other way round', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')
    await expect(scrollers(page)).toHaveCount(2)
    await expect(page.getByLabel('Sync timeline scroll')).toBeChecked()

    await scrollTo(page, 0, 240)
    await expect.poll(() => scrollTopOf(page, 1)).toBe(240)

    await settle(page) // the page ignores scroll events it caused itself until the next frame
    await scrollTo(page, 1, 96)
    await expect.poll(() => scrollTopOf(page, 0)).toBe(96)
  })

  test('stops following once Sync timeline scroll is switched off', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')
    await expect(scrollers(page)).toHaveCount(2)

    await scrollTo(page, 0, 240)
    await expect.poll(() => scrollTopOf(page, 1)).toBe(240)
    await settle(page)

    await page.getByLabel('Sync timeline scroll').uncheck()
    await scrollTo(page, 0, 480)
    await settle(page)

    expect(await scrollTopOf(page, 1)).toBe(240)
  })

  test('follows again when it is switched back on', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=cmp-b')
    await expect(scrollers(page)).toHaveCount(2)

    await page.getByLabel('Sync timeline scroll').uncheck()
    await page.getByLabel('Sync timeline scroll').check()
    await scrollTo(page, 0, 144)
    await expect.poll(() => scrollTopOf(page, 1)).toBe(144)
  })
})

test.describe('Compare — deep links with unknown ids', () => {
  test('two unknown ids show the guard instead of a comparison', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=nope&b=nada')

    await expect(page.getByRole('heading', { name: 'Select two contracts to compare' })).toBeVisible()
    await expect(page.getByTestId('compare-columns')).toHaveCount(0)
    await expect(page.getByTestId('rule-diff')).toHaveCount(0)
    await expect(page.getByTestId('alert-count-chart')).toHaveCount(0)
    await expect(page.getByText(/Shared timeline axis/)).toHaveCount(0)
  })

  test('one known and one unknown id shows a placeholder for the missing side only', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=nada')

    await expect(columns(page).getByRole('heading', { name: 'Alpha Token' })).toBeVisible()
    await expect(columns(page).getByRole('heading', { name: 'No contract selected' })).toBeVisible()
    await expect(page.getByText('Select Contract B to view its alert history.')).toBeVisible()

    await expect(page.getByTestId('rule-diff')).toHaveCount(0)
    await expect(page.getByTestId('alert-count-chart')).toHaveCount(0)
    await expect(page.getByText(/Shared timeline axis/)).toHaveCount(0)
  })

  test('an unknown A with a known B guards the other side', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=nope&b=cmp-b')

    await expect(columns(page).getByRole('heading', { name: 'Beta Pool' })).toBeVisible()
    await expect(page.getByText('Select Contract A to view its alert history.')).toBeVisible()
    await expect(page.getByTestId('rule-diff')).toHaveCount(0)
  })

  test('the pickers still work after an unknown id', async ({ page }) => {
    await seed(page)
    await page.goto('/contracts/compare?a=cmp-a&b=nada')
    await expect(page.getByText('Select Contract B to view its alert history.')).toBeVisible()

    await selectB(page).selectOption('cmp-b')

    await expect(page.getByTestId('rule-diff')).toBeVisible()
    await expect(page.getByText('12 alerts (Alpha Token) vs 12 alerts (Beta Pool)')).toBeVisible()
    await expect(page.getByText('Select Contract B to view its alert history.')).toHaveCount(0)
  })
})
