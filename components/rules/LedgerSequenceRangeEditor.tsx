import type { RuleEditorProps } from './types'

export default function LedgerSequenceRangeEditor({ draft, updateDraft }: RuleEditorProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1">From Ledger</label>
          <input
            type="number"
            min="0"
            step="1"
            placeholder="e.g. 1000000"
            value={draft.ledger_from ?? ''}
            onChange={(e) => {
              const value = e.target.value
              updateDraft({ ledger_from: value === '' ? undefined : parseInt(value, 10) })
            }}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1">To Ledger</label>
          <input
            type="number"
            min="0"
            step="1"
            placeholder="e.g. 1000100"
            value={draft.ledger_to ?? ''}
            onChange={(e) => {
              const value = e.target.value
              updateDraft({ ledger_to: value === '' ? undefined : parseInt(value, 10) })
            }}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Fires when the transaction's ledger sequence falls within this inclusive range. Useful for
        planned upgrade windows.
      </p>
    </div>
  )
}
