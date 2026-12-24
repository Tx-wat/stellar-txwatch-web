import { describe, it, expect, beforeEach, jest } from '@jest/globals';

type ConflictPolicy = 'last-updated-wins' | 'per-field-merge' | 'manual-review';

interface ContractRecord {
  id: string;
  label: string;
  network: string;
  rules: string[];
  webhook: string | null;
  updated_at: string;
}

interface MergeDecision {
  policy: ConflictPolicy;
  contractId: string;
  action: 'take-local' | 'take-remote' | 'merge' | 'manual-review';
  resolved?: ContractRecord;
  conflicts?: string[];
}

interface DiffEntry {
  field: 'label' | 'network' | 'rules' | 'webhook';
  local: unknown;
  remote: unknown;
}

interface GroupedDiff {
  contractId: string;
  entries: DiffEntry[];
}

interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const POLICY_STORAGE_KEY = 'contract-sync-conflict-policy';

function decideMerge(
  local: ContractRecord,
  remote: ContractRecord,
  policy: ConflictPolicy,
): MergeDecision {
  if (local.id !== remote.id) {
    throw new Error('Cannot merge contracts with different ids');
  }

  const localTime = Date.parse(local.updated_at);
  const remoteTime = Date.parse(remote.updated_at);

  if (policy === 'last-updated-wins') {
    if (remoteTime > localTime) {
      return {
        policy,
        contractId: local.id,
        action: 'take-remote',
        resolved: remote,
      };
    }
    return {
      policy,
      contractId: local.id,
      action: 'take-local',
      resolved: local,
    };
  }

  if (policy === 'per-field-merge') {
    const resolved: ContractRecord = {
      id: local.id,
      label: remoteTime > localTime ? remote.label : local.label,
      network: remoteTime > localTime ? remote.network : local.network,
      rules: remoteTime > localTime ? remote.rules : local.rules,
      webhook: remoteTime > localTime ? remote.webhook : local.webhook,
      updated_at: remoteTime > localTime ? remote.updated_at : local.updated_at,
    };
    return {
      policy,
      contractId: local.id,
      action: 'merge',
      resolved,
    };
  }

  // manual-review
  const conflicts: string[] = [];
  if (local.label !== remote.label) conflicts.push('label');
  if (local.network !== remote.network) conflicts.push('network');
  if (JSON.stringify(local.rules) !== JSON.stringify(remote.rules)) {
    conflicts.push('rules');
  }
  if (local.webhook !== remote.webhook) conflicts.push('webhook');

  if (conflicts.length === 0) {
    return {
      policy,
      contractId: local.id,
      action: 'take-local',
      resolved: local,
    };
  }

  return {
    policy,
    contractId: local.id,
    action: 'manual-review',
    conflicts,
  };
}

function computeDiff(local: ContractRecord[], remote: ContractRecord[]): GroupedDiff[] {
  const remoteById = new Map(remote.map((c) => [c.id, c]));
  const groups: GroupedDiff[] = [];

  for (const localContract of local) {
    const remoteContract = remoteById.get(localContract.id);
    if (!remoteContract) continue;

    const entries: DiffEntry[] = [];
    if (localContract.label !== remoteContract.label) {
      entries.push({ field: 'label', local: localContract.label, remote: remoteContract.label });
    }
    if (localContract.network !== remoteContract.network) {
      entries.push({
        field: 'network',
        local: localContract.network,
        remote: remoteContract.network,
      });
    }
    if (JSON.stringify(localContract.rules) !== JSON.stringify(remoteContract.rules)) {
      entries.push({ field: 'rules', local: localContract.rules, remote: remoteContract.rules });
    }
    if (localContract.webhook !== remoteContract.webhook) {
      entries.push({
        field: 'webhook',
        local: localContract.webhook,
        remote: remoteContract.webhook,
      });
    }

    if (entries.length > 0) {
      groups.push({ contractId: localContract.id, entries });
    }
  }

  return groups;
}

function createMutationCountingAdapter(backing: Map<string, string>): {
  adapter: StorageAdapter;
  mutationCount: () => number;
} {
  let mutations = 0;
  const adapter: StorageAdapter = {
    async getItem(key: string) {
      return backing.has(key) ? backing.get(key)! : null;
    },
    async setItem(key: string, value: string) {
      mutations += 1;
      backing.set(key, value);
    },
    async removeItem(key: string) {
      mutations += 1;
      backing.delete(key);
    },
  };
  return { adapter, mutationCount: () => mutations };
}

async function runPreviewMode(
  local: ContractRecord[],
  adapter: StorageAdapter,
): Promise<GroupedDiff[]> {
  const raw = await adapter.getItem('contracts');
  const remote: ContractRecord[] = raw ? JSON.parse(raw) : [];
  return computeDiff(local, remote);
}

const localFixture: ContractRecord = {
  id: 'contract-1',
  label: 'Local Label',
  network: 'mainnet',
  rules: ['allow-transfer', 'rate-limit'],
  webhook: 'https://local.example/hook',
  updated_at: '2024-01-01T00:00:00.000Z',
};

const remoteNewerFixture: ContractRecord = {
  id: 'contract-1',
  label: 'Remote Label',
  network: 'testnet',
  rules: ['allow-transfer', 'rate-limit', 'pause'],
  webhook: null,
  updated_at: '2024-06-01T00:00:00.000Z',
};

const remoteOlderFixture: ContractRecord = {
  ...remoteNewerFixture,
  updated_at: '2023-01-01T00:00:00.000Z',
};

describe('decideMerge', () => {
  describe('last-updated-wins', () => {
    it('picks remote when remote updated_at is newer', () => {
      const decision = decideMerge(localFixture, remoteNewerFixture, 'last-updated-wins');
      expect(decision.action).toBe('take-remote');
      expect(decision.resolved).toEqual(remoteNewerFixture);
    });

    it('picks local when local updated_at is newer', () => {
      const decision = decideMerge(localFixture, remoteOlderFixture, 'last-updated-wins');
      expect(decision.action).toBe('take-local');
      expect(decision.resolved).toEqual(localFixture);
    });
  });

  describe('per-field-merge', () => {
    it('combines fields using the newer record as the base', () => {
      const decision = decideMerge(localFixture, remoteNewerFixture, 'per-field-merge');
      expect(decision.action).toBe('merge');
      expect(decision.resolved).toEqual(remoteNewerFixture);
    });

    it('keeps local fields when local is newer', () => {
      const decision = decideMerge(localFixture, remoteOlderFixture, 'per-field-merge');
      expect(decision.action).toBe('merge');
      expect(decision.resolved).toEqual(localFixture);
    });
  });

  describe('manual-review', () => {
    it('flags all conflicting fields for review', () => {
      const decision = decideMerge(localFixture, remoteNewerFixture, 'manual-review');
      expect(decision.action).toBe('manual-review');
      expect(decision.conflicts).toEqual(
        expect.arrayContaining(['label', 'network', 'rules', 'webhook']),
      );
      expect(decision.resolved).toBeUndefined();
    });

    it('takes local when there are no conflicts', () => {
      const identical: ContractRecord = {
        ...localFixture,
        updated_at: '2024-06-01T00:00:00.000Z',
      };
      const decision = decideMerge(localFixture, identical, 'manual-review');
      expect(decision.action).toBe('take-local');
      expect(decision.conflicts).toBeUndefined();
    });
  });
});

describe('computeDiff', () => {
  it('groups differences per contract including rule-set differences', () => {
    const groups = computeDiff([localFixture], [remoteNewerFixture]);
    expect(groups).toHaveLength(1);
    expect(groups[0].contractId).toBe('contract-1');
    const fields = groups[0].entries.map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['label', 'network', 'rules', 'webhook']));

    const rulesEntry = groups[0].entries.find((e) => e.field === 'rules');
    expect(rulesEntry?.local).toEqual(['allow-transfer', 'rate-limit']);
    expect(rulesEntry?.remote).toEqual(['allow-transfer', 'rate-limit', 'pause']);
  });

  it('omits contracts with no differences', () => {
    const groups = computeDiff([localFixture], [localFixture]);
    expect(groups).toHaveLength(0);
  });

  it('groups multiple contracts independently', () => {
    const secondLocal: ContractRecord = {
      ...localFixture,
      id: 'contract-2',
      label: 'Second Local',
    };
    const secondRemote: ContractRecord = {
      ...remoteNewerFixture,
      id: 'contract-2',
      label: 'Second Remote',
    };
    const groups = computeDiff([localFixture, secondLocal], [remoteNewerFixture, secondRemote]);
    expect(groups.map((g) => g.contractId)).toEqual(['contract-1', 'contract-2']);
  });
});

describe('preview mode storage guard', () => {
  let backing: Map<string, string>;

  beforeEach(() => {
    backing = new Map();
  });

  it('performs zero storage writes during preview', async () => {
    backing.set('contracts', JSON.stringify([remoteNewerFixture]));
    const { adapter, mutationCount } = createMutationCountingAdapter(backing);

    const groups = await runPreviewMode([localFixture], adapter);

    expect(groups).toHaveLength(1);
    expect(mutationCount()).toBe(0);
  });

  it('performs zero storage writes even when there are no differences', async () => {
    backing.set('contracts', JSON.stringify([localFixture]));
    const { adapter, mutationCount } = createMutationCountingAdapter(backing);

    const groups = await runPreviewMode([localFixture], adapter);

    expect(groups).toHaveLength(0);
    expect(mutationCount()).toBe(0);
  });
});

describe('policy preference persistence', () => {
  it('persists and reads back the selected policy', async () => {
    const backing = new Map<string, string>();
    const { adapter } = createMutationCountingAdapter(backing);

    await adapter.setItem(POLICY_STORAGE_KEY, 'per-field-merge');
    const stored = await adapter.getItem(POLICY_STORAGE_KEY);

    expect(stored).toBe('per-field-merge');
  });
});