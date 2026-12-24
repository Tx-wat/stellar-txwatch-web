export const STORAGE_QUOTA_BYTES = 5 * 1024 * 1024 // 5MB typical limit
export const MAX_ALERTS_PER_CONTRACT = 500
export const ALERTS_RETENTION_DAYS = 90
export const MAX_NOTES_LENGTH = 1000
/** Max probe outcomes kept per network in the endpoint health log. */
export const MAX_ENDPOINT_PROBES_PER_NETWORK = 10
/** Probe results younger than this render as "fresh". */
export const ENDPOINT_HEALTH_FRESH_MS = 5 * 60 * 1000
/** Probe results older than this render as "unknown". */
export const ENDPOINT_HEALTH_STALE_MS = 60 * 60 * 1000
/** Storage usage ratio at which the quota early-warning banner appears. */
export const STORAGE_WARNING_RATIO = 0.75
/** Storage usage ratio at which the quota banner escalates to critical. */
export const STORAGE_CRITICAL_RATIO = 0.9
/** Max webhook test outcomes kept per contract in the test history panel. */
export const MAX_WEBHOOK_TEST_OUTCOMES = 10
/** How long a deleted contract (or bulk-deleted batch) can be restored. */
export const UNDO_WINDOW_MS = 8000
