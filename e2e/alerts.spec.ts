import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { STORAGE_KEYS } from '../lib/storageKeys'
import { seedStorage } from './support/seed'

const CONTRACT_A = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC'
const CONTRACT_B = 'CA3D5KRYMCMCZVACQ3YNMCXTREVRFW4SCPOQUELTRQD4Y3O7XR3LQGAS'

const HOUR = 60 * 60 * 1000
const BASE = Date.UTC(2026, 5, 15, 12, 0, 0)

const CONTRACTS = [
  {
    id: 'alerts-a',
    label: 'Alpha Token',
    contract_id: CONTRACT_A,
    network: 'testnet',
    rules: [{ type: 'AnyTransaction' }],
    webhook_url: 'https://example.com/a',
    created_at: BASE - 10 * HOUR,
    updated_at: BASE - 10 * HOUR,
  },
  {
    id: 'alerts-b',
    label: 'Beta Pool',
    contract_id: CONTRACT_B,
    network: 'mainnet',
    rules: [{ type: 'AnyTransaction' }],
    webhook_url: 'https://example.com/b',
    created_at: BASE - 9 * HOUR,
    updated_at: BASE - 9 * HOUR,
  },
]

function alert(hash: string, contract: string, network: string, rule: string, hoursAgo: number, extra = {}) {
  return {
    id: `id-${hash}`,
    contract_id: contract,
    label: contract === CONTRACT_A ? 'Alpha Token' : 'Beta Pool',
    network,
    rule_triggered: rule,
    transaction_hash: hash,
    timestamp: BASE - hoursAgo * HOUR,
    horizon_link: `https://horizon.stellar.org/transactions/${hash}`,
    ...extra,
  }
}

/**
 * Five alerts, newest first: a1, a2, b1, b2, a3.
 *   Alpha Token (testnet): a1, a2        Alpha Token (futurenet): a3
 *   Beta Pool (mainnet):   b1, b2
 */
const ALERTS = [
  alert('txhash-a1', CONTRACT_A, 'testnet', 'transfer', 1, {
    amount: 150,
    function_name: 'transfer',
    delivery_status: 'delivered',
    delivery_retry_count: 0,
    delivery_ms: 420,
  }),
  alert('txhash-a2', CONTRACT_A, 'testnet', 'mint', 2),
  alert('txhash-b1', CONTRACT_B, 'mainnet', 'transfer', 3),
  alert('txhash-b2', CONTRACT_B, 'mainnet', 'burn', 4, { rule_name: 'Burn "big"' }),
  alert('txhash-a3', CONTRACT_A, 'futurenet', 'upgrade', 5),
]

const NEWEST_FIRST = ['txhash-a1', 'txhash-a2', 'txhash-b1', 'txhash-b2', 'txhash-a3']

const cards = (page: Page) => page.locator('a[href^="/contracts/"]').filter({ hasText: 'txhash-' })
const hashes = (list: string[]) => list.map((hash) => new RegExp(hash))

/** The number shown in the stat tile with this caption. */
const stat = (page: Page, caption: string) =>
  // Captions are <p> elements (the nav also has a "Contracts" link, so match on the tag),
  // and the number is the <p> just before its caption.
  page.locator('p', { hasText: new RegExp(`^${caption}$`) }).locator('xpath=preceding-sibling::p[1]')

/** Opens the feed and waits for the seeded alerts to show. */
async function openFeed(page: Page) {
  await seedStorage(page, { [STORAGE_KEYS.CONTRACTS]: CONTRACTS, [STORAGE_KEYS.ALERTS]: ALERTS })
  await page.goto('/alerts')
  await expect(cards(page)).toHaveCount(ALERTS.length)
}

/** Clicks Export CSV and returns the downloaded file's name and text. */
async function exportCsv(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ])
  const path = await download.path()
  return { filename: download.suggestedFilename(), csv: await readFile(path, 'utf8') }
}

/** Splits a CSV line the app wrote (every value quoted, quotes doubled) into its values. */
function csvValues(line: string) {
  return line
    .slice(1, -1)
    .split('","')
    .map((value) => value.replace(/""/g, '"'))
}

const CSV_HEADER =
  '"Time","Contract","Network","Rule","Rule Name","Tx Hash","Function","Amount","Delivery Status","Retry Count","Last Attempt","Latency"'

test.describe('Global alerts feed — listing', () => {
  test('lists every seeded alert, newest first, with the totals', async ({ page }) => {
    await openFeed(page)

    await expect(page.getByRole('heading', { level: 1, name: 'Global Alert Feed' })).toBeVisible()
    await expect(cards(page)).toHaveText(hashes(NEWEST_FIRST))
    await expect(stat(page, 'Total Alerts')).toHaveText('5')
    await expect(stat(page, 'Filtered')).toHaveText('5')
    await expect(stat(page, 'Contracts')).toHaveText('2')
    await expect(stat(page, 'Networks')).toHaveText('3')
  })

  test('shows the rule that fired and, when there is one, the amount', async ({ page }) => {
    await openFeed(page)
    const first = cards(page).filter({ hasText: 'txhash-a1' })
    await expect(first).toContainText('transfer')
    await expect(first).toContainText('150')
    await expect(first).toContainText('XLM')
    await expect(cards(page).filter({ hasText: 'txhash-a2' })).not.toContainText('XLM')
  })

  test('shows an empty state when there are no alerts', async ({ page }) => {
    await seedStorage(page, { [STORAGE_KEYS.CONTRACTS]: CONTRACTS, [STORAGE_KEYS.ALERTS]: [] })
    await page.goto('/alerts')
    await expect(page.getByRole('heading', { name: 'No alerts found' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0)
  })
})

test.describe('Global alerts feed — filters', () => {
  test('filters by network', async ({ page }) => {
    await openFeed(page)
    await page.locator('#network-filter').selectOption('testnet')
    await expect(cards(page)).toHaveText(hashes(['txhash-a1', 'txhash-a2']))
    await expect(stat(page, 'Filtered')).toHaveText('2')
    await expect(stat(page, 'Total Alerts')).toHaveText('5')
  })

  test('filters by contract', async ({ page }) => {
    await openFeed(page)
    await page.locator('#contract-filter').selectOption(CONTRACT_B)
    await expect(cards(page)).toHaveText(hashes(['txhash-b1', 'txhash-b2']))
    await expect(stat(page, 'Filtered')).toHaveText('2')
  })

  test('searches transaction hashes without regard to case', async ({ page }) => {
    await openFeed(page)
    await page.locator('#hash-search').fill('A1')
    await expect(cards(page)).toHaveText(hashes(['txhash-a1']))
    await expect(stat(page, 'Filtered')).toHaveText('1')
  })

  test('combines network and contract', async ({ page }) => {
    await openFeed(page)
    await page.locator('#contract-filter').selectOption(CONTRACT_A)
    await expect(cards(page)).toHaveText(hashes(['txhash-a1', 'txhash-a2', 'txhash-a3']))

    await page.locator('#network-filter').selectOption('futurenet')
    await expect(cards(page)).toHaveText(hashes(['txhash-a3']))
  })

  test('combines all three filters', async ({ page }) => {
    await openFeed(page)
    await page.locator('#contract-filter').selectOption(CONTRACT_A)
    await page.locator('#network-filter').selectOption('testnet')
    await page.locator('#hash-search').fill('a2')
    await expect(cards(page)).toHaveText(hashes(['txhash-a2']))
    await expect(stat(page, 'Filtered')).toHaveText('1')
  })

  test('says so when the filters leave nothing', async ({ page }) => {
    await openFeed(page)
    await page.locator('#contract-filter').selectOption(CONTRACT_A)
    await page.locator('#network-filter').selectOption('mainnet')

    await expect(cards(page)).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'No alerts found' })).toBeVisible()
    await expect(page.getByText('No alerts match your filters')).toBeVisible()
    await expect(stat(page, 'Filtered')).toHaveText('0')
    await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0)
  })

  test('points to the hash when a search finds nothing', async ({ page }) => {
    await openFeed(page)
    await page.locator('#hash-search').fill('does-not-exist')
    await expect(page.getByText('Try a different transaction hash')).toBeVisible()
  })

  test('shows everything again when the filters are cleared', async ({ page }) => {
    await openFeed(page)
    await page.locator('#network-filter').selectOption('mainnet')
    await expect(cards(page)).toHaveCount(2)

    await page.locator('#network-filter').selectOption('all')
    await expect(cards(page)).toHaveCount(5)
  })
})

test.describe('Global alerts feed — sort', () => {
  test('starts newest first and flips to oldest first and back', async ({ page }) => {
    await openFeed(page)
    await expect(page.locator('#sort-order')).toHaveValue('desc')
    await expect(cards(page)).toHaveText(hashes(NEWEST_FIRST))

    await page.locator('#sort-order').selectOption('asc')
    await expect(cards(page)).toHaveText(hashes([...NEWEST_FIRST].reverse()))

    await page.locator('#sort-order').selectOption('desc')
    await expect(cards(page)).toHaveText(hashes(NEWEST_FIRST))
  })

  test('sorts within a filter', async ({ page }) => {
    await openFeed(page)
    await page.locator('#network-filter').selectOption('testnet')
    await page.locator('#sort-order').selectOption('asc')
    await expect(cards(page)).toHaveText(hashes(['txhash-a2', 'txhash-a1']))
  })
})

test.describe('Global alerts feed — CSV export', () => {
  test('downloads a dated CSV file with one row per alert', async ({ page }) => {
    await openFeed(page)
    const { filename, csv } = await exportCsv(page)

    expect(filename).toMatch(/^alert-history-\d{4}-\d{2}-\d{2}\.csv$/)

    const lines = csv.split('\n')
    expect(lines[0]).toBe(CSV_HEADER)
    expect(lines).toHaveLength(1 + ALERTS.length)
    expect(lines.slice(1).map((line) => csvValues(line)[5])).toEqual(NEWEST_FIRST)
  })

  test('writes the alert’s details into its row', async ({ page }) => {
    await openFeed(page)
    const { csv } = await exportCsv(page)
    const row = csv.split('\n').map(csvValues).find((values) => values[5] === 'txhash-a1')!

    expect(row.slice(2, 4)).toEqual(['testnet', 'transfer']) // network, rule
    expect(row[6]).toBe('transfer') // function
    expect(row[7]).toBe('150 XLM') // amount
    expect(row[8]).toBe('delivered') // delivery status
    expect(row[9]).toBe('0') // retry count
    expect(row[11]).toBe('420 ms') // latency
  })

  test('fills in what an alert does not have', async ({ page }) => {
    await openFeed(page)
    const { csv } = await exportCsv(page)
    const row = csv.split('\n').map(csvValues).find((values) => values[5] === 'txhash-a2')!

    expect(row[4]).toBe('') // rule name
    expect(row.slice(6, 12)).toEqual(['N/A', 'N/A', 'unknown', 'N/A', 'N/A', 'N/A'])
  })

  test('quotes values that contain quotes', async ({ page }) => {
    await openFeed(page)
    const { csv } = await exportCsv(page)
    const line = csv.split('\n').find((l) => l.includes('txhash-b2'))!
    expect(line).toContain('"Burn ""big"""')
    expect(csvValues(line)[4]).toBe('Burn "big"')
  })

  test('exports only the alerts the filters leave', async ({ page }) => {
    await openFeed(page)
    await page.locator('#network-filter').selectOption('mainnet')
    await expect(cards(page)).toHaveCount(2)

    const { csv } = await exportCsv(page)
    const lines = csv.split('\n')
    expect(lines).toHaveLength(3)
    expect(lines.slice(1).map((line) => csvValues(line)[5])).toEqual(['txhash-b1', 'txhash-b2'])
  })

  test('exports in the order the feed is sorted', async ({ page }) => {
    await openFeed(page)
    await page.locator('#sort-order').selectOption('asc')
    await expect(cards(page).first()).toContainText('txhash-a3')

    const { csv } = await exportCsv(page)
    expect(
      csv
        .split('\n')
        .slice(1)
        .map((line) => csvValues(line)[5]),
    ).toEqual([...NEWEST_FIRST].reverse())
  })

  test('exports a search result', async ({ page }) => {
    await openFeed(page)
    await page.locator('#hash-search').fill('txhash-b')
    await expect(cards(page)).toHaveCount(2)

    const { csv } = await exportCsv(page)
    expect(csv.split('\n')).toHaveLength(3)
  })
})
