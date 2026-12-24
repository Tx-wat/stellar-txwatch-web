'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { AlertRuleType } from '@/types'
import { getRuleDoc } from '@/lib/ruleDocs'

interface RuleDocsDrawerProps {
  type: AlertRuleType
}

/**
 * Collapsible docs panel for the rule type currently selected in RuleBuilder.
 * Keyboard accessible: Escape closes it and returns focus to the toggle.
 */
export default function RuleDocsDrawer({ type }: RuleDocsDrawerProps) {
  const [open, setOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const doc = getRuleDoc(type)

  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  return (
    <div className="mt-1">
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="text-xs text-indigo-400 hover:text-indigo-300 underline-offset-2 hover:underline"
      >
        {open ? 'Hide rule docs' : 'About this rule'}
      </button>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label={`${type} documentation`}
          className="mt-2 rounded-lg border border-zinc-700 bg-zinc-900 p-3 space-y-2 text-xs text-zinc-300"
        >
          <p>{doc.summary}</p>
          {doc.parameters.length > 0 && (
            <table className="w-full text-left">
              <thead>
                <tr className="text-zinc-500">
                  <th scope="col" className="font-medium pb-1 pr-2">Parameter</th>
                  <th scope="col" className="font-medium pb-1">Meaning</th>
                </tr>
              </thead>
              <tbody>
                {doc.parameters.map((p) => (
                  <tr key={p.name} className="align-top">
                    <td className="pr-2 py-1 font-mono text-zinc-200">{p.name}</td>
                    <td className="py-1">{p.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <a
            href={doc.docsHref}
            target="_blank"
            rel="noreferrer"
            className="inline-block text-indigo-400 hover:text-indigo-300 underline-offset-2 hover:underline"
          >
            Full rule reference
          </a>
        </div>
      )}
    </div>
  )
}
