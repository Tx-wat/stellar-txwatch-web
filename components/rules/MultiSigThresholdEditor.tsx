import type { RuleEditorProps } from './types'

export default function MultiSigThresholdEditor({ draft, updateDraft }: RuleEditorProps) {
  const minSigners = draft.min_signers
  const showComputedLabel =
    minSigners !== undefined && Number.isInteger(minSigners) && minSigners >= 1

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-zinc-400 mb-1">
          Minimum signers <span className="text-zinc-600">(min_signers, at least 1)</span>
        </label>
        <input
          type="number"
          min="1"
          step="1"
          placeholder="e.g. 2"
          value={draft.min_signers ?? ''}
          onChange={(e) => {
            const value = e.target.value
            updateDraft({ min_signers: value === '' ? undefined : parseInt(value, 10) })
          }}
          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
        />
        {showComputedLabel && (
          <p className="text-xs font-mono text-zinc-400 mt-1">
            MultiSigThreshold(&gt;{minSigners} signers)
          </p>
        )}
      </div>
      <p className="text-xs text-zinc-500">
        Fires when the transaction envelope carries more than this many decorated signature entries.
        It counts signatures attached to the submitted envelope — not the signers configured on the
        account — and for fee-bump transactions signatures on both the outer fee-bump envelope and
        the inner transaction envelope are counted.
      </p>
    </div>
  )
}
