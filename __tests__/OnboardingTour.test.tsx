// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import OnboardingTour from '@/components/OnboardingTour'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { trackWindowListeners } from './fixtures/windowListeners'

/** jsdom has no ResizeObserver; the tour creates one to follow its target. */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = []
  disconnected = false
  constructor(readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this)
  }
  observe() {}
  unobserve() {}
  disconnect() {
    this.disconnected = true
  }
}

const STEPS = [
  { title: 'Add Your First Contract', selector: 'data-tour-add-contract' },
  { title: 'Configure Alert Rules', selector: 'data-tour-configure-rules' },
  { title: 'Test Your Webhook', selector: 'data-tour-test-webhook' },
]

/** Puts an element carrying `attribute` on the page, with a fixed bounding box. */
function addTarget(attribute: string, box: { left: number; top: number; width: number; height: number }) {
  const element = document.createElement('button')
  element.setAttribute(attribute, '')
  element.getBoundingClientRect = () =>
    ({
      ...box,
      x: box.left,
      y: box.top,
      right: box.left + box.width,
      bottom: box.top + box.height,
      toJSON: () => ({}),
    }) as DOMRect
  document.body.appendChild(element)
  return element
}

const overlay = (container: HTMLElement) => container.querySelector('.fixed.inset-0') as HTMLElement
const tooltip = (container: HTMLElement) => container.querySelector('.fixed.z-50') as HTMLElement

beforeEach(() => {
  window.localStorage.clear()
  document.body.innerHTML = ''
  FakeResizeObserver.instances = []
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('OnboardingTour — visibility', () => {
  it('shows for a first-time visitor', () => {
    render(<OnboardingTour />)
    expect(screen.getByRole('heading', { name: STEPS[0].title })).toBeInTheDocument()
  })

  it('renders nothing once the tour has been completed', () => {
    window.localStorage.setItem(STORAGE_KEYS.ONBOARDING_COMPLETED, 'true')
    const { container } = render(<OnboardingTour />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('OnboardingTour — step content', () => {
  it('shows the first step’s title, description and progress', () => {
    render(<OnboardingTour />)
    expect(screen.getByRole('heading', { name: 'Add Your First Contract' })).toBeInTheDocument()
    expect(screen.getByText('Click "Add Contract" to register a Soroban contract for monitoring')).toBeInTheDocument()
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
  })

  it('offers Skip and Next, but not Back, on the first step', () => {
    render(<OnboardingTour />)
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
  })

  it('Next moves to the second step and brings Back in', () => {
    render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('heading', { name: 'Configure Alert Rules' })).toBeInTheDocument()
    expect(screen.getByText('Set up rules to trigger alerts on specific contract events')).toBeInTheDocument()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
  })

  it('Back returns to the previous step', () => {
    render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { name: STEPS[0].title })).toBeInTheDocument()
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
  })

  it('walks through all three steps, and the last one says Done instead of Next', () => {
    render(<OnboardingTour />)
    for (const [index, step] of STEPS.entries()) {
      expect(screen.getByRole('heading', { name: step.title })).toBeInTheDocument()
      expect(screen.getByText(`${index + 1} / 3`)).toBeInTheDocument()
      if (index < STEPS.length - 1) {
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      }
    }
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
  })
})

describe('OnboardingTour — dismissal and persistence', () => {
  it('Done on the last step closes the tour and remembers it', () => {
    const { container } = render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(container).toBeEmptyDOMElement()
    expect(window.localStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED)).toBe('true')
  })

  it('Skip closes the tour from any step and remembers it', () => {
    const { container } = render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(container).toBeEmptyDOMElement()
    expect(window.localStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED)).toBe('true')
  })

  it('clicking the dimmed backdrop skips the tour', () => {
    const { container } = render(<OnboardingTour />)
    fireEvent.click(overlay(container))
    expect(container).toBeEmptyDOMElement()
    expect(window.localStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED)).toBe('true')
  })

  it('does not come back on the next visit once it was closed', () => {
    const first = render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    first.unmount()

    const second = render(<OnboardingTour />)
    expect(second.container).toBeEmptyDOMElement()
  })

  it('does not remember anything while the user is still stepping through', () => {
    render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(window.localStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED)).toBeNull()
  })
})

describe('OnboardingTour — accessible text', () => {
  it('exposes the step as a heading followed by its description', () => {
    render(<OnboardingTour />)
    const heading = screen.getByRole('heading', { name: 'Add Your First Contract' })
    expect(heading.nextElementSibling).toHaveTextContent('Click "Add Contract" to register a Soroban contract for monitoring')
  })

  it('gives every control a text name', () => {
    render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    const names = screen.getAllByRole('button').map((button) => button.textContent)
    expect(names).toEqual(['Skip', 'Back', 'Next'])
  })

  it('states progress as text rather than only with the dots', () => {
    render(<OnboardingTour />)
    expect(screen.getByText('1 / 3')).toBeVisible()
  })

  it('hides the decorative backdrop, spotlight and progress dots from assistive technology', () => {
    addTarget(STEPS[0].selector, { left: 100, top: 50, width: 80, height: 20 })
    const { container } = render(<OnboardingTour />)

    expect(overlay(container)).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.border-indigo-400')).toHaveAttribute('aria-hidden', 'true')

    const dots = container.querySelectorAll('.rounded-full')
    expect(dots).toHaveLength(3)
    for (const dot of dots) expect(dot).toHaveAttribute('aria-hidden', 'true')
  })

  it('marks only the current step’s dot as active', () => {
    const { container } = render(<OnboardingTour />)
    const active = () => Array.from(container.querySelectorAll('.rounded-full')).map((d) => d.classList.contains('bg-indigo-600'))
    expect(active()).toEqual([true, false, false])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(active()).toEqual([false, true, false])
  })
})

describe('OnboardingTour — spotlight', () => {
  it('outlines the target of the current step with an 8px margin and places the tooltip below it', () => {
    addTarget(STEPS[0].selector, { left: 100, top: 50, width: 80, height: 20 })
    const { container } = render(<OnboardingTour />)

    const spotlight = container.querySelector('.border-indigo-400') as HTMLElement
    expect(spotlight.style.left).toBe('92px')
    expect(spotlight.style.top).toBe('42px')
    expect(spotlight.style.width).toBe('96px')
    expect(spotlight.style.height).toBe('36px')

    expect(tooltip(container).style.top).toBe('90px') // bottom (70) + 20
  })

  it('moves to the next step’s target', () => {
    addTarget(STEPS[0].selector, { left: 100, top: 50, width: 80, height: 20 })
    addTarget(STEPS[1].selector, { left: 300, top: 400, width: 60, height: 30 })
    const { container } = render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))

    const spotlight = container.querySelector('.border-indigo-400') as HTMLElement
    expect(spotlight.style.left).toBe('292px')
    expect(spotlight.style.top).toBe('392px')
  })

  it('centres the tooltip, with no spotlight, when the target is not on the page', () => {
    const { container } = render(<OnboardingTour />)
    expect(container.querySelector('.border-indigo-400')).toBeNull()
    expect(tooltip(container).style.left).toBe('50%')
    expect(tooltip(container).style.top).toBe('50%')
  })

  it('follows the target when the window is resized', () => {
    const target = addTarget(STEPS[0].selector, { left: 100, top: 50, width: 80, height: 20 })
    const { container } = render(<OnboardingTour />)

    target.getBoundingClientRect = () => ({ left: 200, top: 60, width: 80, height: 20, right: 280, bottom: 80 }) as DOMRect
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })

    const spotlight = container.querySelector('.border-indigo-400') as HTMLElement
    expect(spotlight.style.left).toBe('192px')
    expect(spotlight.style.top).toBe('52px')
  })
})

describe('OnboardingTour — listener lifecycle', () => {
  it('listens for resizes while shown and stops on unmount', () => {
    const listeners = trackWindowListeners()
    const { unmount } = render(<OnboardingTour />)
    expect(listeners.added()).toContain('resize')

    unmount()
    expect(listeners.outstanding()).not.toContain('resize')
    expect(listeners.outstanding()).toEqual([])
    listeners.restore()
  })

  it('disconnects its resize observer on unmount', () => {
    const { unmount } = render(<OnboardingTour />)
    expect(FakeResizeObserver.instances.length).toBeGreaterThan(0)
    unmount()
    expect(FakeResizeObserver.instances.every((observer) => observer.disconnected)).toBe(true)
  })

  it('cleans up when the tour is closed, not only when it is unmounted', () => {
    const listeners = trackWindowListeners()
    render(<OnboardingTour />)
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))

    expect(listeners.outstanding()).toEqual([])
    expect(FakeResizeObserver.instances.every((observer) => observer.disconnected)).toBe(true)
    listeners.restore()
  })

  it('observes nothing for a visitor who already finished the tour', () => {
    window.localStorage.setItem(STORAGE_KEYS.ONBOARDING_COMPLETED, 'true')
    const listeners = trackWindowListeners()
    render(<OnboardingTour />)
    expect(listeners.added()).not.toContain('resize')
    expect(FakeResizeObserver.instances).toHaveLength(0)
    listeners.restore()
  })
})
