import type { RuleEditorProps } from './types'

export default function LargeTransferEditor({ draft, updateDraft, ctx }: RuleEditorProps) {
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-zinc-400 mb-1">
          Asset <span className="text-zinc-600">(optional — SAC/token contract ID)</span>
        </label>
        <input
          type="text"
          placeholder="e.g. C... (leave empty for XLM)"
          value={draft.asset ?? ''}
          onChange={(e) => ctx.onAssetChange(e.target.value)}
          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
        />
        {ctx.decimalsLoading && (
          <p className="text-xs text-zinc-500 mt-1">Fetching token decimals…</p>
        )}
        {!ctx.decimalsLoading && ctx.decimalsError && (
          <p className="text-xs text-red-400 mt-1">{ctx.decimalsError}</p>
        )}
        {!ctx.decimalsLoading && !ctx.decimalsError && ctx.tokenDecimals !== null && (
          <p className="text-xs text-zinc-500 mt-1">Token decimals: {ctx.tokenDecimals}</p>
        )}
      </div>
      {draft.asset ? (
        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1">
            Threshold (token units)
          </label>
          <input
            type="number"
            min="0"
            step="any"
            placeholder="e.g. 1000"
            value={draft.threshold ?? ''}
            onChange={(e) => updateDraft({ threshold: parseFloat(e.target.value) || undefined })}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
          />
          {ctx.liveThresholdError && <p className="text-xs text-red-400 mt-1">{ctx.liveThresholdError}</p>}
        </div>
      ) : (
        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1">
            Threshold (XLM)
          </label>
          <input
            type="number"
            min="0"
            step="any"
            placeholder="e.g. 10000"
            value={draft.threshold_xlm ?? ''}
            onChange={(e) => updateDraft({ threshold_xlm: parseFloat(e.target.value) || undefined })}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
          />
          {ctx.liveThresholdError && <p className="text-xs text-red-400 mt-1">{ctx.liveThresholdError}</p>}
        </div>
      )}
    </div>
  )
}
