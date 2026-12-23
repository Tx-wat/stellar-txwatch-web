import type { RuleEditorProps } from './types'

export default function SourceAccountMatchEditor({ draft, updateDraft }: RuleEditorProps) {
  return (
    <div>
      <label className="block text-xs font-medium text-zinc-400 mb-1">
        Source Account <span className="text-zinc-600">(Stellar G-address)</span>
      </label>
      <input
        type="text"
        placeholder="e.g. GABC...XYZ"
        value={draft.source_account ?? ''}
        onChange={(e) => updateDraft({ source_account: e.target.value.trim() || undefined })}
        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
      />
      <p className="text-xs text-zinc-500 mt-1">
        Triggers when a transaction's source account matches this address.
      </p>
    </div>
  )
}
