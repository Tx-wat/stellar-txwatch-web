'use client'

import type { ContractTag } from '@/types'
import { TAG_LIMITS, type TagValidationError } from '@/lib/tags'

interface TagsEditorProps {
  tags: ContractTag[]
  onChange: (tags: ContractTag[]) => void
  /** Validation results to display. Empty until the user has attempted to save. */
  errors: TagValidationError[]
}

/** Key/value rows for contract tags. Enforces the row cap and shows per-row messages. */
export default function TagsEditor({ tags, onChange, errors }: TagsEditorProps) {
  const atCap = tags.length >= TAG_LIMITS.MAX_TAGS

  function updateRow(index: number, patch: Partial<ContractTag>) {
    onChange(tags.map((t, i) => (i === index ? { ...t, ...patch } : t)))
  }

  function removeRow(index: number) {
    onChange(tags.filter((_, i) => i !== index))
  }

  function addRow() {
    if (atCap) return
    onChange([...tags, { key: '', value: '' }])
  }

  const rowErrors = (index: number) => errors.filter((e) => e.index === index)
  const globalErrors = errors.filter((e) => e.index === -1)
  const inputClass =
    'w-full px-3 py-2 bg-zinc-800 border rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent'

  return (
    <div className="space-y-2">
      {tags.map((tag, index) => {
        const messages = rowErrors(index)
        const keyError = messages.find((e) => e.field === 'key' || e.field === 'duplicate')
        const valueError = messages.find((e) => e.field === 'value')
        return (
          <div key={index} className="space-y-1">
            <div className="flex gap-2">
              <input
                type="text"
                aria-label={`Tag ${index + 1} key`}
                aria-invalid={keyError ? true : undefined}
                value={tag.key}
                onChange={(e) => updateRow(index, { key: e.target.value })}
                placeholder="key"
                maxLength={TAG_LIMITS.MAX_KEY_LENGTH + 10}
                className={`${inputClass} font-mono ${keyError ? 'border-red-700' : 'border-zinc-700'}`}
              />
              <input
                type="text"
                aria-label={`Tag ${index + 1} value`}
                aria-invalid={valueError ? true : undefined}
                value={tag.value}
                onChange={(e) => updateRow(index, { value: e.target.value })}
                placeholder="value"
                maxLength={TAG_LIMITS.MAX_VALUE_LENGTH + 10}
                className={`${inputClass} ${valueError ? 'border-red-700' : 'border-zinc-700'}`}
              />
              <button
                type="button"
                onClick={() => removeRow(index)}
                aria-label={`Remove tag ${index + 1}`}
                className="px-3 rounded-lg border border-zinc-700 text-zinc-400 hover:text-zinc-100 hover:border-zinc-500 text-sm"
              >
                ×
              </button>
            </div>
            {keyError && <p className="text-xs text-red-400">{keyError.message}</p>}
            {valueError && <p className="text-xs text-red-400">{valueError.message}</p>}
          </div>
        )
      })}
      {globalErrors.map((e) => (
        <p key={e.message} className="text-xs text-red-400">{e.message}</p>
      ))}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={addRow}
          disabled={atCap}
          className="text-xs text-indigo-400 hover:text-indigo-300 disabled:text-zinc-600 disabled:cursor-not-allowed"
        >
          + Add tag
        </button>
        <span className="text-xs text-zinc-500">
          {tags.length}/{TAG_LIMITS.MAX_TAGS} tags
        </span>
      </div>
    </div>
  )
}
