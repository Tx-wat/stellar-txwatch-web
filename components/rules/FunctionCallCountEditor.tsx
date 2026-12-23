import type { RuleEditorProps } from './types'

export default function FunctionCallCountEditor({ draft, updateDraft, ctx }: RuleEditorProps) {
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-zinc-400 mb-1">Function Name</label>
        <input
          type="text"
          list={ctx.hasSpec ? ctx.datalistId : undefined}
          placeholder="e.g. mint"
          value={draft.function_name ?? ''}
          onChange={(e) => updateDraft({ function_name: e.target.value })}
          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
        />
        {ctx.liveFunctionNameError && (
          <p className="text-xs text-red-400 mt-1">{ctx.liveFunctionNameError}</p>
        )}
      </div>
      <div>
        <label className="block text-xs font-medium text-zinc-400 mb-1">
          Minimum calls per transaction{' '}
          <span className="text-zinc-600">(min_count, at least 1)</span>
        </label>
        <input
          type="number"
          min="1"
          step="1"
          placeholder="e.g. 3"
          value={draft.min_count ?? ''}
          onChange={(e) => {
            const value = e.target.value
            updateDraft({ min_count: value === '' ? undefined : parseInt(value, 10) })
          }}
          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
        />
      </div>
      <p className="text-xs text-zinc-500">
        Fires when the named function is invoked at least min_count times within a single
        transaction. Counting is per transaction, not per poll cycle, and the function name is
        case-sensitive.
      </p>
    </div>
  )
}
