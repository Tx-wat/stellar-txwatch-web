import type { RuleEditorProps } from './types'

export default function FunctionCalledEditor({ draft, updateDraft, ctx }: RuleEditorProps) {
  return (
    <div>
      <label className="block text-xs font-medium text-zinc-400 mb-1">Function Name</label>
      <input
        type="text"
        list={ctx.hasSpec ? ctx.datalistId : undefined}
        placeholder="e.g. transfer"
        value={draft.function_name ?? ''}
        onChange={(e) => updateDraft({ function_name: e.target.value })}
        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
      />
      {ctx.liveFunctionNameError && <p className="text-xs text-red-400 mt-1">{ctx.liveFunctionNameError}</p>}
    </div>
  )
}
