import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import OnboardingTour from '@/components/OnboardingTour'
import { TOUR_STEPS } from '@/lib/onboardingTourSteps'
import { STORAGE_KEYS } from '@/lib/storageKeys'

const pushMock = vi.fn()
let pathname = '/contracts'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => pathname,
}))

/** Renders a focusable button for every step selector so the spotlight has a target. */
function mountTargets() {
  const nodes: HTMLElement[] = []
  for (const step of TOUR_STEPS) {
    const attr = /^\[(data-tour-[a-z-]+)\]$/.exec(step.selector)?.[1]
    if (!attr) throw new Error(`unexpected selector ${step.selector}`)
    const el = document.createElement('button')
    el.setAttribute(attr, '')
    document.body.appendChild(el)
    nodes.push(el)
  }
  return nodes
}

beforeEach(() => {
  localStorage.clear()
  pushMock.mockClear()
  pathname = '/contracts'
  if (!('ResizeObserver' in globalThis)) {
    Object.assign(globalThis, {
      ResizeObserver: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    })
  }
})

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('OnboardingTour', () => {
  it('has a focusable target for every step', () => {
    mountTargets()
    for (const step of TOUR_STEPS) {
      const el = document.querySelector<HTMLElement>(step.selector)
      expect(el, step.id).not.toBeNull()
      el!.focus()
      expect(document.activeElement, step.id).toBe(el)
    }
  })

  it('walks every step and completes, persisting completion', () => {
    mountTargets()
    render(<OnboardingTour />)

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    for (let i = 0; i < TOUR_STEPS.length - 1; i++) {
      expect(screen.getByRole('heading', { name: TOUR_STEPS[i].title })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    }
    expect(screen.getByRole('heading', { name: TOUR_STEPS[TOUR_STEPS.length - 1].title })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    expect(localStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED)).toBe('true')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('navigates to the next step route when it is a concrete page', () => {
    mountTargets()
    render(<OnboardingTour />)

    // Step 0 (/contracts) -> step 1 (/contracts/new)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(pushMock).toHaveBeenCalledWith('/contracts/new')
  })

  it('does not navigate to dynamic routes, which need a contract id', () => {
    mountTargets()
    render(<OnboardingTour />)

    // Step 0 -> 1 navigates to /contracts/new (concrete).
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Step 1 -> 2 targets /contracts/[id] (dynamic), so no push.
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(pushMock).toHaveBeenCalledTimes(1)
    expect(pushMock).not.toHaveBeenCalledWith('/contracts/[id]')
  })

  it('skip marks the tour completed without walking steps', () => {
    mountTargets()
    render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(localStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED)).toBe('true')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
