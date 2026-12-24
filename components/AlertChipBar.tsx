'use client'

import { chipKey, type AlertChip } from '@/lib/alertChips'

interface AlertChipBarProps {
  chips: AlertChip[]
  /** The single active chip, or null when no filter is applied. */
  active: AlertChip | null
  /** Called with the chip to activate, or null to clear. Clicking the active chip clears it. */
  onSelect: (chip: AlertChip | null) => void
}

function chipLabel(chip: AlertChip): string {
  if (chip.kind === 'rule') return chip.ruleType
  if (chip.kind === 'status') return `Status: ${chip.status}`
  return 'Last 24h'
}

/** Single-select quick filters for the alert history of one contract (#823). */
export default function AlertChipBar({ chips, active, onSelect }: AlertChipBarProps) {
  if (chips.length === 0) return null
  const activeKey = active ? chipKey(active) : null

  return (
    <div role="group" aria-label="Quick filters" className="flex flex-wrap gap-2 mb-4">
      {chips.map((chip) => {
        const key = chipKey(chip)
        const pressed = key === activeKey
        return (
          <button
            key={key}
            type="button"
            aria-pressed={pressed}
            onClick={() => onSelect(pressed ? null : chip)}
            className={`px-2.5 py-1 rounded-full border text-xs transition-colors ${
              pressed
                ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                : 'border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
            }`}
          >
            {chipLabel(chip)}
          </button>
        )
      })}
    </div>
  )
}
