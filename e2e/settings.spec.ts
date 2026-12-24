import { test, expect } from '@playwright/test'
import { STORAGE_KEYS } from '../lib/storageKeys'
import { readStorage, seedStorage } from './support/seed'

const API_KEY = 'sk_live_abcdef123456'
const OTHER_KEY = 'sk_test_zyxwvu987654'

/** Mirrors the page's masking: first four and last four characters, dots between. */
function mask(key: string) {
  if (key.length <= 8) return '•'.repeat(key.length)
  return key.slice(0, 4) + '•'.repeat(key.length - 8) + key.slice(-4)
}

const keyInput = (page: import('@playwright/test').Page) => page.getByPlaceholder('Paste your txwatch-core API key')
const saveButton = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Save Key' })

async function saveKeyThroughTheForm(page: import('@playwright/test').Page, key: string) {
  await keyInput(page).fill(key)
  await saveButton(page).click()
  await expect(page.getByText(mask(key), { exact: true })).toBeVisible()
}

test.describe('Settings — API key', () => {
  test('starts with an empty form where Save Key needs something to save', async ({ page }) => {
    await page.goto('/settings')
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()

    await expect(keyInput(page)).toHaveValue('')
    await expect(saveButton(page)).toBeDisabled()

    await keyInput(page).fill(API_KEY)
    await expect(saveButton(page)).toBeEnabled()

    await keyInput(page).fill('   ')
    await expect(saveButton(page)).toBeDisabled()
  })

  test('hides what is typed until Reveal is pressed', async ({ page }) => {
    await page.goto('/settings')
    await keyInput(page).fill(API_KEY)
    await expect(keyInput(page)).toHaveAttribute('type', 'password')

    await page.getByRole('button', { name: 'Reveal', exact: true }).click()
    await expect(keyInput(page)).toHaveAttribute('type', 'text')
    await expect(keyInput(page)).toHaveValue(API_KEY)

    await page.getByRole('button', { name: 'Hide', exact: true }).click()
    await expect(keyInput(page)).toHaveAttribute('type', 'password')
  })

  test('saving shows the key masked, confirms it, and stores it', async ({ page }) => {
    await page.goto('/settings')
    await keyInput(page).fill(API_KEY)
    await saveButton(page).click()

    await expect(page.getByText('API key saved')).toBeVisible()
    await expect(page.getByText(mask(API_KEY), { exact: true })).toBeVisible()
    await expect(page.getByText(API_KEY, { exact: true })).toHaveCount(0)
    await expect(keyInput(page)).toHaveCount(0)
    expect(await readStorage(page, STORAGE_KEYS.API_KEY)).toBe(API_KEY)
  })

  test('masks a short key completely', async ({ page }) => {
    await page.goto('/settings')
    await saveKeyThroughTheForm(page, 'abcd1234')
    await expect(page.getByText('•'.repeat(8), { exact: true })).toBeVisible()
    await expect(page.getByText('abcd1234', { exact: true })).toHaveCount(0)
  })

  test('stores the key without the spaces around it', async ({ page }) => {
    await page.goto('/settings')
    await keyInput(page).fill(`  ${API_KEY}  `)
    await saveButton(page).click()
    await expect(page.getByText(mask(API_KEY), { exact: true })).toBeVisible()
    expect(await readStorage(page, STORAGE_KEYS.API_KEY)).toBe(API_KEY)
  })

  test('reveals and hides a saved key', async ({ page }) => {
    await seedStorage(page, { [STORAGE_KEYS.API_KEY]: API_KEY })
    await page.goto('/settings')
    await expect(page.getByText(mask(API_KEY), { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Reveal key' }).click()
    await expect(page.getByText(API_KEY, { exact: true })).toBeVisible()
    await expect(page.getByText(mask(API_KEY), { exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Hide key' }).click()
    await expect(page.getByText(mask(API_KEY), { exact: true })).toBeVisible()
    await expect(page.getByText(API_KEY, { exact: true })).toHaveCount(0)
  })

  test('keeps the key after a reload, still masked', async ({ page }) => {
    await page.goto('/settings')
    await saveKeyThroughTheForm(page, API_KEY)

    await page.reload()
    await expect(page.getByText(mask(API_KEY), { exact: true })).toBeVisible()
    await expect(page.getByText(API_KEY, { exact: true })).toHaveCount(0)
    expect(await readStorage(page, STORAGE_KEYS.API_KEY)).toBe(API_KEY)
  })

  test('replacing a key stores the new one', async ({ page }) => {
    await seedStorage(page, { [STORAGE_KEYS.API_KEY]: API_KEY })
    await page.goto('/settings')

    await page.getByRole('button', { name: 'Replace' }).click()
    await expect(page.getByText('New API Key')).toBeVisible()
    await expect(keyInput(page)).toHaveValue(API_KEY)

    await keyInput(page).fill(OTHER_KEY)
    await saveButton(page).click()

    await expect(page.getByText(mask(OTHER_KEY), { exact: true })).toBeVisible()
    expect(await readStorage(page, STORAGE_KEYS.API_KEY)).toBe(OTHER_KEY)
  })

  test('cancelling a replacement keeps the old key', async ({ page }) => {
    await seedStorage(page, { [STORAGE_KEYS.API_KEY]: API_KEY })
    await page.goto('/settings')

    await page.getByRole('button', { name: 'Replace' }).click()
    await keyInput(page).fill(OTHER_KEY)
    await page.getByRole('button', { name: 'Cancel' }).click()

    await expect(page.getByText(mask(API_KEY), { exact: true })).toBeVisible()
    expect(await readStorage(page, STORAGE_KEYS.API_KEY)).toBe(API_KEY)
  })

  test('clearing removes the key and brings back the empty form', async ({ page }) => {
    await seedStorage(page, { [STORAGE_KEYS.API_KEY]: API_KEY })
    await page.goto('/settings')
    await expect(page.getByText(mask(API_KEY), { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Clear', exact: true }).click()

    await expect(page.getByText('API key cleared')).toBeVisible()
    await expect(keyInput(page)).toHaveValue('')
    await expect(saveButton(page)).toBeDisabled()
    await expect(page.getByText(mask(API_KEY), { exact: true })).toHaveCount(0)
    expect(await readStorage(page, STORAGE_KEYS.API_KEY)).toBeNull()

    await page.reload()
    await expect(keyInput(page)).toHaveValue('')
  })
})

test.describe('Settings — explorer preference', () => {
  const explorer = (page: import('@playwright/test').Page, name: RegExp) =>
    page.getByRole('button', { name })

  const STELLAR_EXPERT = /Stellar Expert/
  const STELLARCHAIN = /StellarChain/
  const HORIZON = /Horizon/

  async function storedExplorer(page: import('@playwright/test').Page) {
    const raw = await readStorage(page, STORAGE_KEYS.SETTINGS)
    return raw ? (JSON.parse(raw) as { explorer?: string }).explorer : undefined
  }

  test('starts on Stellar Expert', async ({ page }) => {
    await page.goto('/settings')
    await expect(explorer(page, STELLAR_EXPERT)).toHaveClass(/border-indigo-500/)
    await expect(explorer(page, STELLARCHAIN)).not.toHaveClass(/border-indigo-500/)
    await expect(explorer(page, HORIZON)).not.toHaveClass(/border-indigo-500/)
  })

  test('choosing an explorer selects it, confirms it, and stores it', async ({ page }) => {
    await page.goto('/settings')
    await explorer(page, STELLARCHAIN).click()

    await expect(page.getByText('Explorer preference saved')).toBeVisible()
    await expect(explorer(page, STELLARCHAIN)).toHaveClass(/border-indigo-500/)
    await expect(explorer(page, STELLAR_EXPERT)).not.toHaveClass(/border-indigo-500/)
    expect(await storedExplorer(page)).toBe('stellarchain')
  })

  test('remembers the choice after a reload', async ({ page }) => {
    await page.goto('/settings')
    await explorer(page, HORIZON).click()
    await expect(explorer(page, HORIZON)).toHaveClass(/border-indigo-500/)

    await page.reload()
    await expect(explorer(page, HORIZON)).toHaveClass(/border-indigo-500/)
    await expect(explorer(page, STELLAR_EXPERT)).not.toHaveClass(/border-indigo-500/)
  })

  test('shows a previously stored choice on first load', async ({ page }) => {
    await seedStorage(page, { [STORAGE_KEYS.SETTINGS]: { explorer: 'stellarchain' } })
    await page.goto('/settings')
    await expect(explorer(page, STELLARCHAIN)).toHaveClass(/border-indigo-500/)
  })

  test('changing the explorer leaves the stored API key alone', async ({ page }) => {
    await seedStorage(page, { [STORAGE_KEYS.API_KEY]: API_KEY })
    await page.goto('/settings')
    await explorer(page, STELLARCHAIN).click()
    await expect(page.getByText('Explorer preference saved')).toBeVisible()
    expect(await readStorage(page, STORAGE_KEYS.API_KEY)).toBe(API_KEY)
  })
})

test.describe('Settings — storage diagnostics', () => {
  // The issue asks for the storage diagnostics to be checked, but the settings
  // page does not render any: `getStorageUsage` (lib/storage.ts, added for #596)
  // has no caller under app/ or components/. Mark this as fixme rather than
  // invent selectors for UI that does not exist; replace the body with real
  // assertions when the indicator is added to the page.
  test.fixme('shows how much browser storage is used', async ({ page }) => {
    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: /storage/i })).toBeVisible()
  })
})
