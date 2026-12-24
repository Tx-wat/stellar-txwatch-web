import type { RuleEditorProps } from './types'

export default function HighFeeEditor({ draft, updateDraft }: RuleEditorProps) {
  return (
    <div>
      <label className="block text-xs font-medium text-zinc-400 mb-1">
        Threshold (stroops) <span className="text-zinc-600">(1 XLM = 10,000,000 stroops)</span>
      </label>
      <input
        type="number"
        min="1"
        step="1"
        placeholder="e.g. 100000"
        value={draft.threshold_stroops ?? ''}
        onChange={(e) => updateDraft({ threshold_stroops: parseInt(e.target.value, 10) || undefined })}
        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
      />
    </div>
  )
}
