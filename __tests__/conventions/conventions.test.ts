/**
 * Repository conventions suite (issue #843).
 *
 * Enforces rules that lint cannot express:
 *   1. storage keys are referenced only through lib/storageKeys.ts
 *   2. no high-entropy secret-looking literals in fixtures, tests, examples or docs
 *   3. network calls in app code go only through the api wrapper (lib/api.ts),
 *      except for the sanctioned exceptions in ./allowlist.ts
 *
 * Violations are reported with file and line. To add a sanctioned exception,
 * see CONTRIBUTING.md ("Adding a sanctioned convention exception").
 */
import { describe, expect, it } from 'vitest'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { EXCEPTIONS } from './allowlist'
import {
  applyExceptions,
  collectFiles,
  describeException,
  findViolations,
  formatViolations,
  type Exception,
} from './rules'

const STORAGE_KEY_VALUES = Object.values(STORAGE_KEYS)
const CODE_EXTS = ['ts', 'tsx']
/** This suite's own fixtures intentionally contain violating snippets. */
const SELF_EXCLUDED = ['__tests__/conventions']

function exceptionsFor(rule: Exception['rule']): Exception[] {
  return EXCEPTIONS.filter((e) => e.rule === rule)
}

describe('conventions: allow-list hygiene', () => {
  it('every exception has a reason', () => {
    const missing = EXCEPTIONS.filter((e) => e.reason.trim().length === 0)
    expect(missing.map((e) => `${e.file} [${e.rule}]`)).toEqual([])
  })

  it('has no duplicate file+rule entries', () => {
    const keys = EXCEPTIONS.map((e) => `${e.file}|${e.rule}`)
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([])
  })
})

describe('conventions: repository scan', () => {
  it('storage keys are referenced only via lib/storageKeys.ts', () => {
    const files = collectFiles({
      dirs: ['app', 'components', 'hooks', 'lib', 'types', '__tests__', 'e2e'],
      exts: CODE_EXTS,
      excludePrefixes: [...SELF_EXCLUDED, 'lib/storageKeys.ts'],
    })
    const violations = findViolations('storage-key-literal', files, STORAGE_KEY_VALUES)
    const { unexpected, unused } = applyExceptions(
      violations,
      exceptionsFor('storage-key-literal')
    )
    expect(formatViolations(unexpected)).toEqual([])
    expect(unused.map(describeException)).toEqual([])
  })

  it('no secret-looking literals in fixtures, tests, examples or docs', () => {
    const files = collectFiles({
      dirs: ['__tests__', 'e2e', 'examples', 'docs'],
      files: [
        '.env.example',
        'README.md',
        'ARCHITECTURE.md',
        'CONTRIBUTING.md',
        'DEPLOYMENT.md',
        'TESTING.md',
        'GLOSSARY.md',
        'CHANGELOG.md',
      ],
      exts: ['ts', 'tsx', 'js', 'mjs', 'cjs', 'json', 'md', 'py', 'yml', 'yaml', 'example'],
      excludePrefixes: SELF_EXCLUDED,
    })
    const violations = findViolations('secret-literal', files)
    const { unexpected, unused } = applyExceptions(violations, exceptionsFor('secret-literal'))
    expect(formatViolations(unexpected)).toEqual([])
    expect(unused.map(describeException)).toEqual([])
  })

  it('network calls in app code go through the api wrapper', () => {
    const files = collectFiles({
      dirs: ['app', 'components', 'hooks', 'lib'],
      exts: CODE_EXTS,
      skipDirNames: ['__tests__'],
      excludePrefixes: SELF_EXCLUDED,
    })
    const violations = findViolations('direct-fetch', files)
    const { unexpected, unused } = applyExceptions(violations, exceptionsFor('direct-fetch'))
    expect(formatViolations(unexpected)).toEqual([])
    expect(unused.map(describeException)).toEqual([])
  })
})

describe('conventions: detectors catch seeded violations', () => {
  const seeded = (path: string, content: string) => [{ path, content }]

  it('flags a raw storage key literal', () => {
    const hits = findViolations(
      'storage-key-literal',
      seeded('components/Seed.tsx', "localStorage.getItem('txwatch_contracts')"),
      STORAGE_KEY_VALUES
    )
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ file: 'components/Seed.tsx', line: 1 })
  })

  it('flags a txwatch-prefixed key that is not in the registry', () => {
    const hits = findViolations(
      'storage-key-literal',
      seeded('hooks/Seed.ts', "const k = 'txwatch_unregistered'"),
      STORAGE_KEY_VALUES
    )
    expect(hits).toHaveLength(1)
  })

  it('flags a secret-looking literal in a fixture', () => {
    const hits = findViolations(
      'secret-literal',
      seeded('__tests__/seed.test.ts', "const apiKey = 'Zx9kP2mQ7vLr4TnW8sYc3HbJ6fDa'")
    )
    expect(hits).toHaveLength(1)
  })

  it('flags a Stellar secret seed', () => {
    const seed = 'S' + 'A'.repeat(55)
    const hits = findViolations('secret-literal', seeded('docs/seed.md', `seed: ${seed}`))
    expect(hits).toHaveLength(1)
  })

  it('ignores a placeholder that is not secret-named', () => {
    const hits = findViolations(
      'secret-literal',
      seeded('__tests__/ok.test.ts', "const label = 'Zx9kP2mQ7vLr4TnW8sYc3HbJ6fDa'")
    )
    expect(hits).toHaveLength(0)
  })

  it('flags a direct fetch outside the wrapper', () => {
    const hits = findViolations(
      'direct-fetch',
      seeded('components/Seed.tsx', 'const res = await fetch(url)')
    )
    expect(hits).toHaveLength(1)
  })

  it('does not flag the sanctioned apiFetch wrapper call', () => {
    const hits = findViolations(
      'direct-fetch',
      seeded('components/Seed.tsx', "const c = await apiFetch('/contracts')")
    )
    expect(hits).toHaveLength(0)
  })

  it('reports an exception whose file no longer violates as unused', () => {
    const { unused } = applyExceptions([], [
      { file: 'gone.ts', rule: 'direct-fetch', reason: 'stale' },
    ])
    expect(unused).toHaveLength(1)
  })
})
