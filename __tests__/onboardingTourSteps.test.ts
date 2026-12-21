/**
 * Registry checks for the onboarding tour (issue #844).
 *
 * - every primary app route has at least one tour step
 * - every step selector targets a data-tour attribute that exists in the source
 * - step ids are unique and routes are well formed
 */
import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { TOUR_STEPS } from '@/lib/onboardingTourSteps'

const ROOT = path.resolve(__dirname, '..')

/** Landing page is not a product surface, so the tour does not need a step for it. */
const ROUTES_WITHOUT_TOUR_STEP = new Set(['/'])

function appRoutes(dir = path.join(ROOT, 'app'), prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name.startsWith('_') || entry.name === '__tests__') return []
      return appRoutes(full, `${prefix}/${entry.name}`)
    }
    return entry.name === 'page.tsx' ? [prefix || '/'] : []
  })
}

function sourceText(dirs: string[]): string {
  const read = (dir: string): string =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) return entry.name === '__tests__' ? [] : [read(full)]
      return /\.(ts|tsx)$/.test(entry.name) ? [fs.readFileSync(full, 'utf8')] : []
    }).join('\n')
  return dirs.map((d) => read(path.join(ROOT, d))).join('\n')
}

describe('onboarding tour registry', () => {
  it('covers every primary route in the app inventory', () => {
    const stepRoutes = new Set(TOUR_STEPS.map((s) => s.route))
    const uncovered = appRoutes()
      .filter((route) => !ROUTES_WITHOUT_TOUR_STEP.has(route))
      .filter((route) => !stepRoutes.has(route))
    expect(uncovered).toEqual([])
  })

  it('has unique step ids', () => {
    const ids = TOUR_STEPS.map((s) => s.id)
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
  })

  it('uses well-formed routes and non-empty copy', () => {
    for (const step of TOUR_STEPS) {
      expect(step.route, step.id).toMatch(/^\//)
      expect(step.title.trim(), step.id).not.toBe('')
      expect(step.description.trim(), step.id).not.toBe('')
    }
  })

  it('every selector points at a data-tour attribute present in the source', () => {
    const source = sourceText(['app', 'components', 'hooks', 'lib'])
    const missing = TOUR_STEPS.filter((step) => {
      const match = /^\[(data-tour-[a-z-]+)\]$/.exec(step.selector)
      if (!match) return true
      return !source.includes(match[1])
    }).map((step) => `${step.id}: ${step.selector}`)
    expect(missing).toEqual([])
  })
})
