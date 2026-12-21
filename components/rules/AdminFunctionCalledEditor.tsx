import type { RuleEditorProps } from './types'

export default function AdminFunctionCalledEditor({ draft, updateDraft, ctx }: RuleEditorProps) {
  return (
    <div>
      <label className="block text-xs font-medium text-zinc-400 mb-1">
        Function Names <span className="text-zinc-600">(comma separated)</span>
      </label>
      <input
        type="text"
        list={ctx.hasSpec ? ctx.datalistId : undefined}
        placeholder="e.g. set_admin, upgrade, migrate"
        value={draft.function_names?.join(', ') ?? ''}
        onChange={(e) =>
          updateDraft({
            function_names: e.target.value
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          })
        }
        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
      />
    </div>
  )
}
