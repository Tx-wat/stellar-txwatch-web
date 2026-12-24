/**
 * Keyboard traversal helpers for list-style feeds (#834).
 *
 * Rows are identified by a stable key (alert transaction hash, timestamp and rule),
 * so focus can follow a row when live ingestion inserts or reorders entries.
 */

export const FEED_NAV_KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End'] as const

/**
 * Index to focus after a navigation key, or null when the key is not a navigation key.
 * Movement clamps at both ends rather than wrapping. From no focused row (-1), ArrowDown
 * and ArrowUp both land on the first row.
 */
export function getNextFeedIndex(current: number, key: string, length: number): number | null {
  if (length <= 0) return null
  switch (key) {
    case 'ArrowDown':
      return current < 0 ? 0 : Math.min(current + 1, length - 1)
    case 'ArrowUp':
      return current <= 0 ? 0 : Math.min(current - 1, length - 1)
    case 'Home':
      return 0
    case 'End':
      return length - 1
    default:
      return null
  }
}

/**
 * Locate a row by its stable key after the list has changed. Returns -1 when the row
 * has been removed (for example, filtered out), so the caller can fall back to a neighbour.
 */
export function findFeedIndexByKey(keys: readonly string[], key: string | null): number {
  if (key === null) return -1
  return keys.indexOf(key)
}
