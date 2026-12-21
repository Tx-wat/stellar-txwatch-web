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
