import { z } from 'zod'
import {
  NetworkSchema,
  AlertRuleTypeSchema,
  AlertRuleSchema,
  WatchedContractSchema,
  AlertPayloadSchema,
  RuleTemplateSchema,
} from '@/lib/schemas'
import type { CredentialStorageMode } from '@/lib/credentialStorage'

// Types are inferred from the zod schemas in lib/schemas.ts, which are the
// single source of truth for both compile-time types and runtime validation.
export type Network = z.infer<typeof NetworkSchema>
export type AlertRuleType = z.infer<typeof AlertRuleTypeSchema>

export type ExplorerId = 'stellar-expert' | 'stellarchain' | 'horizon'

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported'

export interface NotificationEventToggles {
  /** Browser notification when a new alert is received/fired. */
  alertFired: boolean
  /** Browser notification when an alert delivery fails. */
  deliveryFailed: boolean
}

/** User-tunable alert retention/quota bounds. Unset fields fall back to the
 *  compile-time defaults in lib/constants.ts. */
export interface RetentionSettings {
  /** Days to keep an alert before it's pruned. */
  retentionDays?: number
  /** Max stored alerts kept per contract. */
  perContractCap?: number
  /** Percentage (0-100) of the storage quota at which aggressive pruning kicks in. */
  quotaBudgetPercent?: number
}

export interface AppSettings {
  explorer: ExplorerId
  soundNotification: boolean
  /** Selected alert sound preset id. */
  soundPreset?: 'beep' | 'chime' | 'ping' | 'low'
  /** Alert sound volume (0..1). */
  soundVolume?: number
  pushNotification?: boolean
  /** Per-event browser notification opt-ins. Defaults preserve legacy pushNotification behavior. */
  notificationEvents?: NotificationEventToggles
  apiKeyStorageMode?: 'local' | 'session'
  streamTokenStorageMode?: 'local' | 'session'
  /** User-tunable retention/quota overrides. Absent means "use the compile-time defaults". */
  retention?: RetentionSettings
}

/** Alert rule configuration for monitoring contract events.
 * 
 * Types must stay in sync with the Rust `AlertRule` struct in stellar-txwatch-core.
 */
export interface AlertRule {
  /** Rule type - one of: AnyTransaction, LargeTransfer, FunctionCalled, AdminFunctionCalled,
   *  TransactionFailed, SorobanInvocation, InsufficientFunds, SourceAccountMatch, TimeWindow,
   *  LedgerSequenceRange, FunctionCallCount. May also be a type the dashboard doesn't yet
   *  render — see
   *  lib/schemas.ts's AlertRuleSchema for why those are preserved rather than rejected. */
  type: AlertRuleType
  /** Optional user-supplied label for this rule (max 60 characters). */
  name?: string
  threshold_xlm?: number
  asset?: string
  threshold?: number
  /** HighFee: alert when a transaction's fee exceeds this many stroops (1 XLM = 10,000,000 stroops) */
  threshold_stroops?: number
  function_names?: string[]
  /** Single function name to monitor; rule triggers when this function is called */
  function_name?: string
  // SourceAccountMatch
  /** Stellar G-address to match against the transaction source account */
  source_account?: string
  // MultiSigThreshold
  /** Fires when the envelope carries more than this many decorated signatures (> 0).
   *  Counts signatures attached to the submitted envelope, not the account's configured
   *  signers; fee-bump outer and inner envelope signatures both count. */
  min_signers?: number
  // TimeWindow
  /** UTC hours (0–23) during which the wrapped rule is active */
  hours_utc?: number[]
  /** Days of week (0 = Mon … 6 = Sun) during which the wrapped rule is active */
  weekdays?: number[]
  /** Rule type to wrap inside the TimeWindow constraint */
  wrap_rule?: string
  // FunctionCallCount
  /** Minimum invocations of `function_name` within a single transaction (≥ 1) */
  min_count?: number
  // LedgerSequenceRange
  /** Inclusive lower bound of the ledger sequence range */
  ledger_from?: number
  /** Inclusive upper bound of the ledger sequence range */
  ledger_to?: number
}

/** Watched contract configuration with associated alert rules.
 * 
 * Types must stay in sync with the Rust `Contract` struct in stellar-txwatch-core.
 */
/** A single contract tag. Limits are enforced by lib/tags.ts. */
export interface ContractTag {
  key: string
  value: string
}

export interface WatchedContract {
  /** Unique identifier for the watched contract */
  id: string
  /** User-defined label for the contract */
  label: string
  /** Soroban contract ID (starts with C, 56 base-32 chars) */
  contract_id: string
  /** Network name: mainnet, testnet, or futurenet */
  network: Network
  /** Alert rules configured for this contract */
  rules: AlertRule[]
  /** Webhook URL to receive alerts when rules fire */
  webhook_url: string
  webhook_secret?: string
  created_at: number
  /** Unix timestamp (ms) when the contract was last updated */
  updated_at: number
  instanceLiveUntilLedgerSeq?: number
  /** Free-text folder/group name used to organise contracts (e.g. "Production", "Client A"). */
  group?: string
  /** Whether alerts are currently enabled for this contract. Missing means enabled. */
  enabled?: boolean
  /** Free-text notes attached to the contract. */
  notes?: string
  /** Optional secondary webhook endpoint used as a fallback. */
  fallback_webhook_url?: string
  /** Ordered key/value tags attached to the contract. Keys are unique. */
  tags?: ContractTag[]
}

export type DeliveryStatus = 'delivered' | 'retrying' | 'failed'

export interface AlertPayload {
  /** Stable identity derived from the core idempotency key
   *  ({contract_id}:{transaction_hash}:{rule_type}). Always present on alerts
   *  added via addAlert() or backfilled by the v4 migration; used for
   *  dedupe, delivery-status upserts, and React list keys. */
  id: string
  /** User-defined contract label */
  label: string
  /** Soroban contract ID */
  contract_id: string
  /** Network where the contract is deployed */
  network: string
  /** Rule type that was triggered */
  rule_triggered: string
  /** Optional rule name echoed by the core engine (mirrors AlertRule.name). */
  rule_name?: string
  transaction_hash: string
  /** Optional function name involved in the trigger */
  function_name?: string
  /** Optional amount transferred (in stroops) */
  amount?: number
  /** Unix timestamp (ms) when the transaction occurred */
  timestamp: number
  /** Horizon.link URL for the transaction */
  horizon_link: string
  /** Webhook delivery status reported by the core engine.
   *  Absent for older alerts stored before this field existed. */
  delivery_status?: DeliveryStatus
  /** Number of retry attempts the core engine has made for this alert. */
  delivery_retry_count?: number
  /** Timestamp (ms) of the last delivery attempt. */
  delivery_last_attempt?: number
  /** Webhook delivery latency in milliseconds (time from transaction to delivery).
   *  Absent for older alerts stored before this field existed, or for mock data. */
  delivery_ms?: number
}

declare global {
  interface Window {
    freighter?: {
      isConnected: () => Promise<boolean>
      getPublicKey: () => Promise<string>
      getNetwork?: () => Promise<string>
      getNetworkDetails?: () => Promise<{
        network?: string
        networkPassphrase: string
      }>
      requestAccess?: () => Promise<string>
      signTransaction?: (xdr: string, options: { networkPassphrase: string }) => Promise<string>
    }
    __freighterPublicKey?: string | null
  }
}

/** Reusable set of alert rules saved from the RuleBuilder (max 50-char name). */
export type RuleTemplate = z.infer<typeof RuleTemplateSchema>
