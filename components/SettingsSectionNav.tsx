'use client'

import { useEffect, useState, type MouseEvent } from 'react'
import {
  SETTINGS_SECTIONS,
  SETTINGS_SECTION_SHORTCUTS,
  adjacentSectionId,
} from '@/lib/settingsSections'

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

function focusSection(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

/**
 * Anchor list for the settings page. The active section (the one most of
 * its card is in view for) is marked with aria-current. `[` and `]` move
 * between sections when focus is not in a form field.
 */
export default function SettingsSectionNav() {
  const [activeId, setActiveId] = useState<string | null>(SETTINGS_SECTIONS[0]?.id ?? null)

  useEffect(() => {
    const elements = SETTINGS_SECTIONS
      .map((s) => document.getElementById(s.id))
      .filter((el): el is HTMLElement => el !== null)
    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActiveId(visible[0].target.id)
      },
      { rootMargin: '-20% 0px -70% 0px' }
    )
    elements.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isTypingTarget(event.target)) return
      if (event.key !== SETTINGS_SECTION_SHORTCUTS.next && event.key !== SETTINGS_SECTION_SHORTCUTS.previous) return
      const direction = event.key === SETTINGS_SECTION_SHORTCUTS.next ? 'next' : 'previous'
      const target = adjacentSectionId(activeId, direction)
      if (!target) return
      event.preventDefault()
      setActiveId(target)
      focusSection(target)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeId])

  function handleClick(event: MouseEvent<HTMLAnchorElement>, id: string) {
    // Let the browser set the hash (deep link) but also move focus to the section.
    event.preventDefault()
    window.history.replaceState(null, '', `#${id}`)
    setActiveId(id)
    focusSection(id)
  }

  return (
    <nav aria-label="Settings sections" className="text-sm">
      <ul className="flex flex-wrap gap-2">
        {SETTINGS_SECTIONS.map((section) => {
          const current = section.id === activeId
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                aria-current={current ? 'location' : undefined}
                onClick={(e) => handleClick(e, section.id)}
                className={`inline-block rounded-md border px-2.5 py-1 transition-colors ${
                  current
                    ? 'border-indigo-500 bg-indigo-500/10 text-indigo-300'
                    : 'border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {section.label}
              </a>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-xs text-zinc-600">
        Press <kbd className="font-mono">]</kbd> or <kbd className="font-mono">[</kbd> to move between sections.
      </p>
    </nav>
  )
}
