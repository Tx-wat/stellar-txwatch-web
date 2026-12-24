import React, { useMemo } from 'react';
import type { WatchedContract } from '../types';

export type SyncDiffField = 'label' | 'network' | 'rules' | 'webhook';

export interface SyncDiffEntry {
  contractId: string;
  field: SyncDiffField;
  localValue: string;
  remoteValue: string;
  ruleSetDiff?: {
    added: string[];
    removed: string[];
  };
}

export interface SyncDiffPreviewProps {
  local: WatchedContract[];
  remote: WatchedContract[];
  /** Optional title shown above the preview. */
  title?: string;
  /** Optional callback when the user dismisses the preview. */
  onClose?: () => void;
}

function normalizeRules(rules: unknown): string[] {
  if (!Array.isArray(rules)) return [];
  return rules
    .map((r) => {
      if (typeof r === 'string') return r;
      if (r && typeof r === 'object') {
        const obj = r as Record<string, unknown>;
        if (typeof obj.id === 'string') return obj.id;
        if (typeof obj.name === 'string') return obj.name;
        try {
          return JSON.stringify(obj);
        } catch {
          return String(obj);
        }
      }
      return String(r);
    })
    .sort();
}

function diffRuleSets(localRules: unknown, remoteRules: unknown) {
  const local = normalizeRules(localRules);
  const remote = normalizeRules(remoteRules);
  const localSet = new Set(local);
  const remoteSet = new Set(remote);
  const added = remote.filter((r) => !localSet.has(r));
  const removed = local.filter((r) => !remoteSet.has(r));
  return { added, removed };
}

function ruleSetsEqual(localRules: unknown, remoteRules: unknown): boolean {
  const { added, removed } = diffRuleSets(localRules, remoteRules);
  return added.length === 0 && removed.length === 0;
}

function hasWebhook(contract: WatchedContract): boolean {
  const c = contract as unknown as Record<string, unknown>;
  if (typeof c.webhookUrl === 'string' && c.webhookUrl.trim().length > 0) return true;
  if (typeof c.webhook === 'string' && c.webhook.trim().length > 0) return true;
  if (c.webhook && typeof c.webhook === 'object') return true;
  return false;
}

function contractIdOf(contract: WatchedContract): string {
  const c = contract as unknown as Record<string, unknown>;
  const id = c.id ?? c.contractId ?? c.address;
  return typeof id === 'string' ? id : String(id ?? '');
}

function contractLabelOf(contract: WatchedContract): string {
  const c = contract as unknown as Record<string, unknown>;
  const label = c.label ?? c.name;
  return typeof label === 'string' ? label : '';
}

function contractNetworkOf(contract: WatchedContract): string {
  const c = contract as unknown as Record<string, unknown>;
  const network = c.network ?? c.chain ?? c.chainId;
  return network == null ? '' : String(network);
}

/**
 * Computes grouped differences between local and remote contract collections.
 * Pure function: performs no storage reads or writes.
 */
export function computeSyncDiff(
  local: WatchedContract[],
  remote: WatchedContract[],
): SyncDiffEntry[] {
  const localById = new Map<string, WatchedContract>();
  for (const c of local) localById.set(contractIdOf(c), c);
  const remoteById = new Map<string, WatchedContract>();
  for (const c of remote) remoteById.set(contractIdOf(c), c);

  const ids = new Set<string>([...localById.keys(), ...remoteById.keys()]);
  const entries: SyncDiffEntry[] = [];

  for (const id of ids) {
    const l = localById.get(id);
    const r = remoteById.get(id);

    const localLabel = l ? contractLabelOf(l) : '';
    const remoteLabel = r ? contractLabelOf(r) : '';
    if (localLabel !== remoteLabel) {
      entries.push({
        contractId: id,
        field: 'label',
        localValue: localLabel,
        remoteValue: remoteLabel,
      });
    }

    const localNetwork = l ? contractNetworkOf(l) : '';
    const remoteNetwork = r ? contractNetworkOf(r) : '';
    if (localNetwork !== remoteNetwork) {
      entries.push({
        contractId: id,
        field: 'network',
        localValue: localNetwork,
        remoteValue: remoteNetwork,
      });
    }

    const localRules = l ? (l as unknown as Record<string, unknown>).rules : undefined;
    const remoteRules = r ? (r as unknown as Record<string, unknown>).rules : undefined;
    if (!ruleSetsEqual(localRules, remoteRules)) {
      entries.push({
        contractId: id,
        field: 'rules',
        localValue: normalizeRules(localRules).join(', '),
        remoteValue: normalizeRules(remoteRules).join(', '),
        ruleSetDiff: diffRuleSets(localRules, remoteRules),
      });
    }

    const localWebhook = l ? hasWebhook(l) : false;
    const remoteWebhook = r ? hasWebhook(r) : false;
    if (localWebhook !== remoteWebhook) {
      entries.push({
        contractId: id,
        field: 'webhook',
        localValue: localWebhook ? 'present' : 'absent',
        remoteValue: remoteWebhook ? 'present' : 'absent',
      });
    }
  }

  return entries;
}

const FIELD_LABELS: Record<SyncDiffField, string> = {
  label: 'Label',
  network: 'Network',
  rules: 'Rules',
  webhook: 'Webhook',
};

export default function SyncDiffPreview({
  local,
  remote,
  title = 'Sync preview (dry run)',
  onClose,
}: SyncDiffPreviewProps) {
  const entries = useMemo(() => computeSyncDiff(local, remote), [local, remote]);

  const grouped = useMemo(() => {
    const map = new Map<string, SyncDiffEntry[]>();
    for (const entry of entries) {
      const list = map.get(entry.contractId) ?? [];
      list.push(entry);
      map.set(entry.contractId, list);
    }
    return Array.from(map.entries());
  }, [entries]);

  return (
    <section
      className="sync-diff-preview"
      aria-label="Sync diff preview"
      data-testid="sync-diff-preview"
    >
      <header className="sync-diff-preview__header">
        <h2>{title}</h2>
        <p className="sync-diff-preview__note">
          Preview only — no changes have been written to storage.
        </p>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close preview">
            Close
          </button>
        )}
      </header>

      {grouped.length === 0 ? (
        <p className="sync-diff-preview__empty" data-testid="sync-diff-empty">
          Local and remote contracts are in sync.
        </p>
      ) : (
        <ul className="sync-diff-preview__groups">
          {grouped.map(([contractId, diffs]) => (
            <li
              key={contractId}
              className="sync-diff-preview__group"
              data-testid={`sync-diff-group-${contractId}`}
            >
              <h3 className="sync-diff-preview__contract-id">{contractId}</h3>
              <ul className="sync-diff-preview__fields">
                {diffs.map((diff) => (
                  <li
                    key={`${diff.contractId}-${diff.field}`}
                    className={`sync-diff-preview__field sync-diff-preview__field--${diff.field}`}
                    data-testid={`sync-diff-${contractId}-${diff.field}`}
                  >
                    <span className="sync-diff-preview__field-name">
                      {FIELD_LABELS[diff.field]}
                    </span>
                    <div className="sync-diff-preview__values">
                      <span className="sync-diff-preview__local">
                        <strong>Local:</strong> {diff.localValue || '—'}
                      </span>
                      <span className="sync-diff-preview__remote">
                        <strong>Remote:</strong> {diff.remoteValue || '—'}
                      </span>
                    </div>
                    {diff.ruleSetDiff && (
                      <div className="sync-diff-preview__rules">
                        {diff.ruleSetDiff.added.length > 0 && (
                          <div className="sync-diff-preview__rules-added">
                            <strong>Added remotely:</strong>{' '}
                            {diff.ruleSetDiff.added.join(', ')}
                          </div>
                        )}
                        {diff.ruleSetDiff.removed.length > 0 && (
                          <div className="sync-diff-preview__rules-removed">
                            <strong>Removed remotely:</strong>{' '}
                            {diff.ruleSetDiff.removed.join(', ')}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}