'use client'

interface PrefillNoteProps {
  onClear: () => void
}

/** Shown under a field that was prefilled from the last registration; clears that field only. */
export default function PrefillNote({ onClear }: PrefillNoteProps) {
  return (
    <p className="mt-1.5 flex items-center gap-2 text-xs text-indigo-300">
      <span>Prefilled from last registration</span>
      <button
        type="button"
        onClick={onClear}
        className="underline underline-offset-2 hover:text-indigo-200 transition-colors"
      >
        clear
      </button>
    </p>
  )
}
