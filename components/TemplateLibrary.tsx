'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useContracts } from '@/hooks/useContracts'
import { saveContract } from '@/lib/storage'
import {
  deleteRuleTemplate,
  duplicateRuleTemplate,
  exportRuleTemplates,
  getRuleTemplates,
  importRuleTemplates,
  onRuleTemplatesChange,
} from '@/lib/ruleTemplates'
import type { RuleTemplate } from '@/types'

function downloadJson(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 100)
}

export default function TemplateLibrary() {
  const { contracts } = useContracts()
  const [templates, setTemplates] = useState<RuleTemplate[]>([])
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({})
  const [applyTarget, setApplyTarget] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    const refresh = () => setTemplates(getRuleTemplates())
    refresh()
    return onRuleTemplatesChange(refresh)
  }, [])

  const selectedTemplates = useMemo(
    () => templates.filter((t) => selectedIds[t.id]),
    [templates, selectedIds],
  )

  function toggleSelected(id: string) {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  function handleExportSelected() {
    const list = selectedTemplates.length > 0 ? selectedTemplates : templates
    downloadJson(`txwatch-rule-templates-${new Date().toISOString().slice(0, 10)}.json`, exportRuleTemplates(list))
    setMessage(`Exported ${list.length} template(s).`)
    setErrors([])
  }

  function handleDuplicate(id: string) {
    const copy = duplicateRuleTemplate(id)
    if (copy) {
      setMessage(`Duplicated template as "${copy.name}".`)
      setErrors([])
    }
  }

  function handleDelete(id: string) {
    deleteRuleTemplate(id)
    setSelectedIds((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    setMessage('Template deleted.')
    setErrors([])
  }

  function handleApply(template: RuleTemplate) {
    const contractId = applyTarget[template.id] || contracts[0]?.id
    const contract = contracts.find((c) => c.id === contractId)
    if (!contract) {
      setErrors(['Select a contract to apply this template.'])
      return
    }
    const next = {
      ...contract,
      rules: [...(contract.rules || []), ...template.rules.map((r) => ({ ...r }))],
      updated_at: Date.now(),
    }
    saveContract(next as any)
    setMessage(`Applied "${template.name}" to ${contract.label || contract.contract_id}.`)
    setErrors([])
  }

  async function handleImportFile(file: File | null) {
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const result = importRuleTemplates(parsed)
      setMessage(result.imported.length > 0 ? `Imported ${result.imported.length} template(s).` : null)
      setErrors(result.errors)
    } catch (e) {
      setErrors([`Invalid JSON: ${e instanceof Error ? e.message : 'parse error'}`])
      setMessage(null)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">Rule templates</h2>
          <p className="text-sm text-zinc-500 mt-1">
            Manage reusable rule sets. Export/import uses validated JSON and deduplicates names on import.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Import templates JSON"
            onChange={(e) => handleImportFile(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300"
          >
            Import JSON
          </button>
          <button
            type="button"
            onClick={handleExportSelected}
            className="px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300"
          >
            {selectedTemplates.length > 0 ? `Export selected (${selectedTemplates.length})` : 'Export all'}
          </button>
        </div>
      </div>

      {message && <p className="text-sm text-green-400">{message}</p>}
      {errors.length > 0 && (
        <div className="rounded-lg border border-red-900/60 bg-red-950/20 p-3">
          <p className="text-sm font-medium text-red-300">Import errors</p>
          <ul className="mt-1 space-y-1 text-xs text-red-300 list-disc list-inside">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {templates.length === 0 ? (
        <p className="text-sm text-zinc-500">No saved templates yet. Save a rule set from the rule builder or import a JSON file.</p>
      ) : (
        <div className="space-y-3">
          {templates.map((template) => (
            <div key={template.id} className="border border-zinc-800 rounded-lg p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={!!selectedIds[template.id]}
                    onChange={() => toggleSelected(template.id)}
                    className="mt-1 rounded border-zinc-600 bg-zinc-800 text-indigo-500"
                    aria-label={`Select ${template.name}`}
                  />
                  <div>
                    <p className="text-sm font-medium text-zinc-100">{template.name}</p>
                    <p className="text-xs text-zinc-500">
                      {template.rules.length} rule{template.rules.length === 1 ? '' : 's'} · Created {new Date(template.created_at).toLocaleString()}
                    </p>
                  </div>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDuplicate(template.id)}
                    className="px-2 py-1 text-xs rounded border border-zinc-700 text-zinc-300 hover:border-zinc-500"
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(template.id)}
                    className="px-2 py-1 text-xs rounded border border-red-900/60 text-red-300 hover:border-red-700"
                  >
                    Delete
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label={`Apply ${template.name} to contract`}
                  value={applyTarget[template.id] ?? ''}
                  onChange={(e) => setApplyTarget((prev) => ({ ...prev, [template.id]: e.target.value }))}
                  className="bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1.5 text-xs text-zinc-200 min-w-[220px]"
                >
                  <option value="">Select contract…</option>
                  {contracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label || c.contract_id}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleApply(template)}
                  className="px-3 py-1.5 text-xs rounded-md bg-indigo-600 hover:bg-indigo-500 text-white"
                >
                  Apply to contract
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
