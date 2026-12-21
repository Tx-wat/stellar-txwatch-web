import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { MAX_NOTES_LENGTH } from '@/lib/constants'
import { WatchedContractSchema } from '@/lib/schemas'

/**
 * Bounds that live in lib/constants.ts. Each must have exactly one definition
 * site, and schema-side limits must be derived from the constant, not repeated.
 */
const BOUNDED_CONSTANTS = [
  'STORAGE_QUOTA_BYTES',
  'MAX_ALERTS_PER_CONTRACT',
  'ALERTS_RETENTION_DAYS',
  'MAX_NOTES_LENGTH',
  'MAX_ENDPOINT_PROBES_PER_NETWORK',
  'ENDPOINT_HEALTH_FRESH_MS',
  'ENDPOINT_HEALTH_STALE_MS',
  'STORAGE_WARNING_RATIO',
  'STORAGE_CRITICAL_RATIO',
]

const SOURCE_ROOTS = ['app', 'components', 'hooks', 'lib', 'types']

function collectSourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__' || entry === 'node_modules') continue
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) {
      out.push(...collectSourceFiles(full))
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

describe('constants ownership', () => {
  it('defines each bounded constant in lib/constants.ts only', () => {
    const files = SOURCE_ROOTS.flatMap((root) => collectSourceFiles(path.resolve(process.cwd(), root)))
    for (const name of BOUNDED_CONSTANTS) {
      const pattern = new RegExp(`\\b(const|let|var)\\s+${name}\\s*=`)
      const definedIn = files
        .filter((file) => pattern.test(readFileSync(file, 'utf8')))
        .map((file) => path.relative(process.cwd(), file).split(path.sep).join('/'))
      expect(definedIn, `${name} is defined outside lib/constants.ts`).toEqual(['lib/constants.ts'])
    }
  })
})

describe('schema bounds match constants', () => {
  const contract = (notes: string) => ({
    id: 'c1',
    label: 'Label',
    contract_id: 'CABC',
    network: 'testnet' as const,
    rules: [],
    webhook_url: 'https://example.com/hook',
    created_at: 0,
    updated_at: 0,
    notes,
  })

  it('accepts notes at MAX_NOTES_LENGTH', () => {
    expect(WatchedContractSchema.safeParse(contract('a'.repeat(MAX_NOTES_LENGTH))).success).toBe(true)
  })

  it('rejects notes one character over MAX_NOTES_LENGTH', () => {
    expect(WatchedContractSchema.safeParse(contract('a'.repeat(MAX_NOTES_LENGTH + 1))).success).toBe(false)
  })
})
