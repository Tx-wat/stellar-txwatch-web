/**
 * Heading-order guard (#758).
 *
 * A static check of the route and component sources, so it needs no database,
 * wallet or router. It enforces the convention documented in CONTRIBUTING.md:
 *
 *  - every route (`page.tsx`, `not-found.tsx`, `error.tsx`) owns exactly one h1
 *    (components may not render a competing h1, except the shared page headers
 *    listed below);
 *  - within a file, a heading is never more than one level deeper than the
 *    previous one, and a file's first heading is at most h2 (h3 for ContractCard,
 *    whose pages supply the h2 above it).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, it, expect } from 'vitest'

const ROOT = process.cwd()

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx$/.test(name)) out.push(full)
  }
  return out
}

function headingLevels(source: string): number[] {
  return [...source.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]))
}

const rel = (f: string) => relative(ROOT, f).split('\\').join('/')

const routeFiles = walk(join(ROOT, 'app')).filter((f) =>
  /(page|not-found|error)\.tsx$/.test(f) && !/global-error|loading/.test(f)
)
const componentFiles = walk(join(ROOT, 'components'))

/** Shared page headers that legitimately own the route's h1. */
const COMPONENTS_WITH_H1 = new Set(['components/ContractListToolbar.tsx', 'components/ContractHeader.tsx'])

/** Components whose heading sits under a section heading supplied by the page (ContractCard titles are h3 under an h2 list heading). */
const FIRST_HEADING_MAX: Record<string, number> = { 'components/ContractCard.tsx': 3 }

describe('heading hierarchy', () => {
  it.each(routeFiles.map((f) => [rel(f), f]))('%s has a single h1 and ordered headings', (_name, file) => {
    const levels = headingLevels(readFileSync(file, 'utf8'))
    const h1s = levels.filter((l) => l === 1).length
    if (rel(file) === 'app/contracts/page.tsx') {
      // The list route's h1 lives in ContractListToolbar.
      expect(h1s).toBe(0)
    } else {
      expect(h1s).toBeLessThanOrEqual(1)
    }
    // A route file may define a modal (h2) before its page h1, so its first heading is at most h2.
    expectNoSkips(levels, 2)
  })

  it('every route renders an h1 (directly or through its shared header)', () => {
    const withoutH1 = routeFiles
      .filter((f) => headingLevels(readFileSync(f, 'utf8')).filter((l) => l === 1).length === 0)
      .map(rel)
    expect(withoutH1.sort()).toEqual(['app/contracts/page.tsx'])
  })

  it.each(componentFiles.map((f) => [rel(f), f]))('%s starts at h2 or below and has no skips', (name, file) => {
    const levels = headingLevels(readFileSync(file, 'utf8'))
    if (!COMPONENTS_WITH_H1.has(name)) expect(levels).not.toContain(1)
    expectNoSkips(levels, FIRST_HEADING_MAX[name] ?? 2)
  })
})

/** The first heading may be at most `firstMax`; each later one at most one deeper than its predecessor. */
function expectNoSkips(levels: number[], firstMax: number) {
  if (levels.length === 0) return
  expect(levels[0]!).toBeLessThanOrEqual(firstMax)
  for (let i = 1; i < levels.length; i++) {
    expect(levels[i]!).toBeLessThanOrEqual(levels[i - 1]! + 1)
  }
}
