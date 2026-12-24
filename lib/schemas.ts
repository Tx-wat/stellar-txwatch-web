import { z } from 'zod'
import { MAX_NOTES_LENGTH } from '@/lib/constants'

export const NetworkSchema = z.enum(['mainnet', 'testnet', 'futurenet'])

export const ConflictPolicySchema = z.enum([
  'last-updated-wins',
  'per-field-merge',
  'manual-review',
])

export type ConflictPolicy = z.infer<typeof ConflictPolicySchema>

export const DEFAULT_CONFLICT_POLICY: ConflictPolicy = 'last-updated-wins'

export const AlertRuleTypeSchema = z.enum([
  'AnyTransaction',
  'LargeTransfer',
  'FunctionCalled',
  'AdminFunctionCalled',
  'TransactionFailed',
  'HighFee',
  'SorobanInvocation',
  'InsufficientFunds',
  'SourceAccountMatch',
  'MultiSigThreshold',
  'TimeWindow',
  'LedgerSequenceRange',
  'FunctionCallCount',
])

// `type` is intentionally `z.string()` rather than `AlertRuleTypeSchema`, and
// the object is `.passthrough()`: core can define rule variants the
// dashboard's RuleBuilder doesn't yet render (e.g. a batch/catalog type added
// to core before the UI catches up). Rejecting those here would drop the
// *entire* contract on load, since `load()` fails the whole array when any
// element fails `safeParse` — not just the one unsupported rule. Unknown
// rule shapes must round-trip untouched instead (issue #732); known-type
// field shapes are still validated by the optional fields below.
export const AlertRuleSchema = z
  .object({
    type: z.string(),
    name: z.string().optional(),
    threshold_xlm: z.number().optional(),
    asset: z.string().optional(),
    threshold: z.number().optional(),
    threshold_stroops: z.number().optional(),
    function_names: z.array(z.string()).optional(),
    function_name: z.string().optional(),
    // SourceAccountMatch
    source_account: z.string().optional(),
    // MultiSigThreshold
    min_signers: z.number().optional(),
    // TimeWindow
    hours_utc: z.array(z.number()).optional(),
    weekdays: z.array(z.number()).optional(),
    wrap_rule: z.string().optional(),
    // FunctionCallCount
    min_count: z.number().optional(),
    // LedgerSequenceRange
    ledger_from: z.number().optional(),
    ledger_to: z.number().optional(),
  })
  .passthrough()

export const RuleTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(50),
  rules: z.array(AlertRuleSchema),
  created_at: z.number(),
})

export const WatchedContractSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    contract_id: z.string(),
    network: NetworkSchema,
    rules: z.array(AlertRuleSchema),
    webhook_url: z.string(),
    webhook_secret: z.string().optional(),
    created_at: z.number(),
    updated_at: z.number(),
    instanceLiveUntilLedgerSeq: z.number().optional(),
    enabled: z.boolean().optional().default(true),
    group: z.string().optional(),
    notes: z.string().max(MAX_NOTES_LENGTH).optional(),
    tags: z.array(z.object({ key: z.string(), value: z.string() })).optional(),
  })
  .passthrough()

export const AlertPayloadSchema = z
  .object({
    id: z.string().optional(),
    label: z.string(),
    contract_id: z.string(),
    network: z.string(),
    rule_triggered: z.string(),
    rule_name: z.string().optional(),
    transaction_hash: z.string(),
    function_name: z.string().optional(),
    amount: z.number().optional(),
    timestamp: z.number(),
    horizon_link: z.string(),
    delivery_status: z.enum(['delivered', 'retrying', 'failed']).optional(),
    delivery_retry_count: z.number().optional(),
    delivery_last_attempt: z.number().optional(),
    delivery_latency_ms: z.number().optional(),
  })
  .passthrough()
