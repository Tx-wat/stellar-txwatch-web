import type { RuleEditorProps } from './types'

function parseIntList(value: string): number[] | undefined {
  const nums = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => Number(s))
    .filter((n) => Number.isInteger(n))
  return nums.length > 0 ? nums : undefined
}

export default function TimeWindowEditor({ draft, updateDraft, ctx }: RuleEditorProps) {
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-zinc-400 mb-1">
          UTC Hours{' '}
          <span className="text-zinc-600">(comma separated, 0–23, optional)</span>
        </label>
        <input
          type="text"
          placeholder="e.g. 9, 10, 11, 14"
          value={draft.hours_utc?.join(', ') ?? ''}
          onChange={(e) => updateDraft({ hours_utc: parseIntList(e.target.value) })}
          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-zinc-400 mb-1">
          Weekdays{' '}
          <span className="text-zinc-600">(comma separated, 0=Mon … 6=Sun, optional)</span>
        </label>
        <input
          type="text"
          placeholder="e.g. 0, 1, 2, 3, 4"
          value={draft.weekdays?.join(', ') ?? ''}
          onChange={(e) => updateDraft({ weekdays: parseIntList(e.target.value) })}
          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-zinc-400 mb-1">
          Wrap Rule <span className="text-zinc-600">(optional — apply window to this rule type)</span>
        </label>
        <select
          value={draft.wrap_rule ?? ''}
          onChange={(e) => updateDraft({ wrap_rule: e.target.value || undefined })}
          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
        >
          <option value="">— none —</option>
          {ctx.wrapRuleOptions.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <p className="text-xs text-zinc-500 mt-1">
          When set, the time window constrains this inner rule type instead of all transactions.
        </p>
      </div>
    </div>
  )
}
