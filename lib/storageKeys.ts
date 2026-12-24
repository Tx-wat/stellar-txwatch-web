/**
 * Single source of truth for every browser storage key used by the app.
 *
 * Never write a storage key as a string literal anywhere else — import it from
 * here instead. `__tests__/storageKeys.test.ts` fails if a literal slips in.
 */
export const STORAGE_KEYS = {
  /** localStorage — registered contracts */
  CONTRACTS: 'txwatch_contracts',
  /** localStorage — alert history for all contracts */
  ALERTS: 'txwatch_alerts',
  /** localStorage — user settings (see getSettings/saveSettings) */
  SETTINGS: 'txwatch_settings',
  /** localStorage — schema version used by migrateStorage */
  STORAGE_VERSION: 'txwatch_storage_version',
  /** localStorage — backend API key */
  API_KEY: 'txwatch_api_key',
  /** localStorage — storage mode for the backend API key */
  API_KEY_STORAGE_MODE: 'txwatch_api_key_storage_mode',
  /** localStorage — planned stream bearer token */
  STREAM_TOKEN: 'txwatch_stream_token',
  /** localStorage — storage mode for the stream bearer token */
  STREAM_TOKEN_STORAGE_MODE: 'txwatch_stream_token_storage_mode',
  /** localStorage — saved RuleBuilder templates */
  RULE_TEMPLATES: 'txwatch_rule_templates',
  /** localStorage — local/UTC timezone display preference */
  TIMEZONE_MODE: 'txwatch_timezone_mode',
  /** localStorage — connected Freighter public key */
  FREIGHTER_PUBLIC_KEY: 'freighter_public_key',
  /** sessionStorage — id of the contract just created, highlighted once on the list page */
  LAST_CREATED_CONTRACT: 'txwatch_last_created_contract',
  /** sessionStorage — unsaved draft of the add-contract form */
  NEW_CONTRACT_DRAFT: 'txwatch_new_contract_draft',
  /** localStorage — whether the user has completed the onboarding tour */
  ONBOARDING_COMPLETED: 'txwatch_onboarding_completed',
  /** localStorage — recently viewed contract ids (up to 5, newest first) */
  RECENTLY_VIEWED: 'txwatch_recently_viewed',
  /** localStorage — cross-device sync conflict resolution policy preference */
  SYNC_CONFLICT_POLICY: 'txwatch_sync_conflict_policy',
  /** localStorage — capped log of RPC endpoint probe outcomes per network */
  ENDPOINT_HEALTH: 'txwatch_endpoint_health',
  /** localStorage — capped webhook test outcomes per contract (secret-free) */
  WEBHOOK_TEST_HISTORY: 'txwatch_webhook_test_history',
  /** localStorage — non-secret attributes of the last successful registration (prefill) */
  LAST_REGISTRATION: 'txwatch_last_registration',
  /** localStorage — last storage quota band the user dismissed ('warning' | 'critical') */
  STORAGE_BANNER_DISMISSED: 'txwatch_storage_banner_dismissed',
  /** localStorage — capped per-contract log of configuration edits (see lib/contractChangeLog) */
  CONTRACT_CHANGE_LOG: 'txwatch_contract_change_log',
} as const

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS]
