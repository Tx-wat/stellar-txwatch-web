import '@testing-library/jest-dom'
import { vi } from 'vitest'

// Some legacy suites still use Jest's `jest` global while running under Vitest.
Object.assign(globalThis, { jest: vi })

/**
 * Shared failure diagnostics for storage-driven suites.
 *
 * Usage (in a test or shared fixture setup):
 *
 *   import { dumpStorageState } from '../vitest.setup'
 *
 *   afterEach((ctx) => {
 *     if (ctx.task.result?.state === 'fail') {
 *       dumpStorageState(['seeded:items', 'seeded:identities'])
 *     }
 *   })
 *
 * The helper is a no-op unless the current test has failed, so passing runs
 * emit nothing. When a test fails it prints a bounded summary per key:
 * the key name, parsed record counts, and the first few divergent entry ids.
 */

const MAX_KEYS = 10
const MAX_ENTRIES = 5
const MAX_STRING = 120

type StorageLike = {
  getItem?: (key: string) => string | null
  length?: number
  key?: (index: number) => string | null
}

function resolveStorage(): StorageLike | undefined {
  const g = globalThis as unknown as {
    localStorage?: StorageLike
    sessionStorage?: StorageLike
  }
  return g.localStorage ?? g.sessionStorage
}

function readRaw(key: string): string | null {
  const storage = resolveStorage()
  if (storage?.getItem) {
    try {
      return storage.getItem(key)
    } catch {
      return null
    }
  }
  const g = globalThis as unknown as Record<string, unknown>
  const value = g[key]
  if (value === undefined) return null
  return typeof value === 'string' ? value : JSON.stringify(value)
}

function summarizeValue(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return `array(${value.length})`
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>)
    return `object(${keys.length} keys)`
  }
  const str = String(value)
  return str.length > MAX_STRING ? `${str.slice(0, MAX_STRING)}…` : str
}

function extractEntryIds(value: unknown): string[] {
  const ids: string[] = []
  const pushId = (entry: unknown, index: number) => {
    if (entry && typeof entry === 'object') {
      const record = entry as Record<string, unknown>
      const id = record.id ?? record.key ?? record.uuid ?? record.name
      if (id !== undefined && id !== null) {
        ids.push(String(id))
        return
      }
    }
    ids.push(`#${index}`)
  }

  if (Array.isArray(value)) {
    value.forEach((entry, index) => pushId(entry, index))
  } else if (value && typeof value === 'object') {
    Object.entries(value as Record<string, unknown>).forEach(([key, entry], index) =>
      pushId(entry, index),
    )
  }
  return ids
}

function summarizeKey(key: string): string {
  const raw = readRaw(key)
  if (raw === null) return `  ${key}: <missing>`

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    const preview = raw.length > MAX_STRING ? `${raw.slice(0, MAX_STRING)}…` : raw
    return `  ${key}: <unparsed string> ${preview}`
  }

  const ids = extractEntryIds(parsed)
  const divergent = ids.slice(0, MAX_ENTRIES)
  const more = ids.length > MAX_ENTRIES ? ` …(+${ids.length - MAX_ENTRIES} more)` : ''
  return `  ${key}: ${summarizeValue(parsed)} entries=[${divergent.join(', ')}]${more}`
}

export function dumpStorageState(keys: string[]): void {
  // Only emit when the current test has failed; passing runs stay silent.
  const current = (globalThis as unknown as { __vitest_current_test__?: { result?: { state?: string } } })
    .__vitest_current_test__
  const state = current?.result?.state
  if (state !== 'fail') return

  const bounded = keys.slice(0, MAX_KEYS)
  const lines = bounded.map(summarizeKey)
  if (keys.length > MAX_KEYS) {
    lines.push(`  …(+${keys.length - MAX_KEYS} more keys)`)
  }
  // eslint-disable-next-line no-console
  console.error(`[storage-state dump]\n${lines.join('\n')}`)
}

export default dumpStorageState