import { useState, useMemo, useCallback } from 'react';

export type SortDirection = 'asc' | 'desc';
export type SortField = 'timestamp' | 'delivery_status';

export interface SortableEntry {
  timestamp: string | number;
  delivery_status?: string | null;
  transaction_hash?: string;
}

export interface UseSortedLogReturn<T extends SortableEntry> {
  sortedEntries: T[];
  sortDirection: SortDirection;
  sortField: SortField;
  toggleSort: () => void;
  setSortDirection: (dir: SortDirection) => void;
  setSortField: (field: SortField) => void;
}

// Failed deliveries rank first in ascending order (#651)
const DELIVERY_RANK: Record<string, number> = { failed: 0, retrying: 1, delivered: 2 };
const UNKNOWN_RANK = 3;

function toMillis(value: string | number): number {
  return typeof value === 'number' ? value : Date.parse(value);
}

function deliveryRank(status: string | null | undefined): number {
  if (typeof status !== 'string') return UNKNOWN_RANK;
  return DELIVERY_RANK[status.trim().toLowerCase()] ?? UNKNOWN_RANK;
}

function compareTimestamps(
  a: SortableEntry,
  b: SortableEntry,
  timestampKey: string,
  direction: SortDirection,
): number {
  const ta = toMillis(a[timestampKey] as string | number);
  const tb = toMillis(b[timestampKey] as string | number);
  if (isNaN(ta) || isNaN(tb)) return 0;
  if (ta !== tb) return direction === 'desc' ? tb - ta : ta - tb;
  // Identical timestamps: break ties on transaction_hash so the order is stable (#657)
  const ha = String(a.transaction_hash ?? '');
  const hb = String(b.transaction_hash ?? '');
  const tie = ha < hb ? -1 : ha > hb ? 1 : 0;
  return direction === 'desc' ? -tie : tie;
}

export function useSortedLog<T extends SortableEntry>(
  entries: T[],
  initialDir: SortDirection = 'desc',
  timestampKey: keyof T & string = 'timestamp',
): UseSortedLogReturn<T> {
  const [sortDirection, setSortDirection] = useState<SortDirection>(initialDir);
  const [sortField, setSortField] = useState<SortField>('timestamp');

  const sortedEntries = useMemo(() => {
    return [...entries].sort((a, b) => {
      if (sortField === 'delivery_status') {
        const ra = deliveryRank(a.delivery_status);
        const rb = deliveryRank(b.delivery_status);
        if (ra !== rb) return sortDirection === 'asc' ? ra - rb : rb - ra;
        // Same rank (including unknown-status legacy entries): fall back to timestamp
        // ordering with transaction_hash tie-breaking so the result is deterministic.
        return compareTimestamps(a, b, timestampKey, sortDirection);
      }
      return compareTimestamps(a, b, timestampKey, sortDirection);
    });
  }, [entries, sortDirection, sortField, timestampKey]);

  const toggleSort = useCallback(() => {
    setSortDirection(prev => (prev === 'desc' ? 'asc' : 'desc'));
  }, []);

  return { sortedEntries, sortDirection, sortField, toggleSort, setSortDirection, setSortField };
}
