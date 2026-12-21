import type { AlertRule, AlertRuleType } from '@/types'
import type { ReactElement } from 'react'

export interface RuleEditorContext {
  exportedFunctions?: string[] | null
  specFunctions: string[]
  specLoading: boolean
  hasSpec: boolean
  datalistId: string
  decimalsLoading: boolean
  decimalsError: string | null
  tokenDecimals: number | null
  liveThresholdError: string | null
  liveFunctionNameError: string | null
  onAssetChange: (value: string) => void
  wrapRuleOptions: AlertRuleType[]
}

export interface RuleEditorProps {
  draft: AlertRule
  updateDraft: (patch: Partial<AlertRule>) => void
  ctx: RuleEditorContext
}

export interface RuleTypeRegistryEntry {
  type: AlertRuleType
  label: string
  example: string
  Editor: ((props: RuleEditorProps) => ReactElement | null) | null
  createEmpty: () => AlertRule
}
