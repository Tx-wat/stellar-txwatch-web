import { STORAGE_KEYS } from '@/lib/storageKeys'

/** The snapshot file format version. Increment when the schema changes. */
const SNAPSHOT_VERSION = 1 as const

/**
 * Contracts are exported with their persisted shape. Legacy exports may use
 * `address` instead of `contract_id`, so both are allowed here.
 */
export interface StoredContractExport {
  id: string
  label: string
  network: string
  address?: string
  contract_id?: string
  rules?: unknown[]
  webhook_url?: string
  webhook_secret?: string
  created_at?: number
  updated_at?: number
  notes?: string
  [key: string]: unknown
}

export interface ContractExportSnapshot {
  version: typeof SNAPSHOT_VERSION
  exportedAt: string
  count: number
  contracts: StoredContractExport[]
}

const MAX_NOTES_LENGTH = 1000

function normalizeNotes(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return trimmed.slice(0, MAX_NOTES_LENGTH)
}

function normalizeContract(contract: StoredContractExport): StoredContractExport {
  const normalized: StoredContractExport = { ...contract }
  const notes = normalizeNotes(contract.notes)
  if (notes === undefined) {
    delete normalized.notes
  } else {
    normalized.notes = notes
  }
  return normalized
}

function readContractsFromStorage(storageKey: string): StoredContractExport[] {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return []
    return JSON.parse(raw) as StoredContractExport[]
  } catch {
    console.warn(`[exportStorage] Could not read key "${storageKey}" from localStorage`)
    return []
  }
}

export function buildContractSnapshot(
  storageKey: string = STORAGE_KEYS.CONTRACTS,
): ContractExportSnapshot {
  const contracts = readContractsFromStorage(storageKey).map(normalizeContract)
  return {
    version: SNAPSHOT_VERSION,
    exportedAt: new Date().toISOString(),
    count: contracts.length,
    contracts,
  }
}

export function exportContractsAsJson(storageKey?: string): string {
  return JSON.stringify(buildContractSnapshot(storageKey), null, 2)
}

export function exportContractsAsBlob(storageKey?: string): Blob {
  return new Blob([exportContractsAsJson(storageKey)], { type: 'application/json' })
}

/** Same snapshot format as `buildContractSnapshot`, limited to the given contract IDs (#653). */
export function buildSelectedContractSnapshot(
  ids: string[],
  storageKey: string = STORAGE_KEYS.CONTRACTS,
): ContractExportSnapshot {
  const wanted = new Set(ids)
  const contracts = readContractsFromStorage(storageKey)
    .filter((contract) => wanted.has(contract.id))
    .map(normalizeContract)
  return {
    version: SNAPSHOT_VERSION,
    exportedAt: new Date().toISOString(),
    count: contracts.length,
    contracts,
  }
}

export function exportSelectedContractsAsBlob(ids: string[], storageKey?: string): Blob {
  const json = JSON.stringify(buildSelectedContractSnapshot(ids, storageKey), null, 2)
  return new Blob([json], { type: 'application/json' })
}

/**
 * Validates and parses a JSON string that was previously exported via
 * `exportContractsAsJson`. Throws a descriptive error on invalid input.
 */
export function parseContractSnapshot(json: string): ContractExportSnapshot {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new Error('Invalid JSON: cannot parse contract snapshot')
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as ContractExportSnapshot).version !== SNAPSHOT_VERSION ||
    !Array.isArray((parsed as ContractExportSnapshot).contracts)
  ) {
    throw new Error(
      'Invalid snapshot format: expected { version: 1, contracts: [...] }',
    )
  }

  const snapshot = parsed as ContractExportSnapshot
  return {
    ...snapshot,
    contracts: snapshot.contracts.map(normalizeContract),
  }
}

/**
 * A single per-row reconciliation error, shared by the JSON snapshot and CSV
 * import flows so both can render the same summary and downloadable report.
 */
export interface ImportReconciliationRow {
  /** 1-based input row number (index + 1 for snapshots). */
  row: number
  /** Safe identifier for the row (contract id / label), when available. */
  identifier: string
  /** Field that failed validation. */
  field: string
  /** Human-readable reason the row was rejected. */
  reason: string
  /** Suggested fix for the user. */
  suggestedFix: string
}

export interface ImportReconciliationSummary {
  accepted: number
  duplicated: number
  rejected: number
  errors: ImportReconciliationRow[]
}

const VALID_NETWORKS = ['mainnet', 'testnet', 'futurenet']

const SECRET_KEY_PATTERN = /(secret|token|password|passwd|api[-_]?key|private[-_]?key|credential)/i
const SECRET_VALUE_PATTERN = /^(sk|rk|pk)_(live|test)_|^ghp_|^xox[baprs]-|^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./

/** Masks a value if it looks like secret material; returns it unchanged otherwise. */
export function maskSecretValue(value: unknown): string {
  if (value === undefined || value === null) return ''
  const str = typeof value === 'string' ? value : String(value)
  if (SECRET_VALUE_PATTERN.test(str)) return '[REDACTED]'
  return str
}

/**
 * Returns a shallow copy of the contract with secret-like fields masked, safe
 * for inclusion in downloadable reconciliation reports.
 */
export function sanitizeContractForReport(
  contract: StoredContractExport,
): Record<string, unknown> {
  const safe: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(contract)) {
    if (SECRET_KEY_PATTERN.test(key)) {
      safe[key] = value === undefined || value === null ? '' : '[REDACTED]'
    } else if (typeof value === 'string') {
      safe[key] = maskSecretValue(value)
    } else {
      safe[key] = value
    }
  }
  return safe
}

function safeIdentifier(contract: StoredContractExport): string {
  const raw = contract.id ?? contract.label ?? contract.contract_id
  if (raw === undefined || raw === null) return ''
  return maskSecretValue(raw)
}

/**
 * Validates that each contract in a snapshot has the minimum required fields.
 * Returns an array of error strings (empty = valid).
 */
export function validateSnapshotContracts(snapshot: ContractExportSnapshot): string[] {
  return collectSnapshotReconciliation(snapshot).errors.map(
    (e) => `Contract at index ${e.row - 1} ${e.reason}`,
  )
}

/**
 * Validates a snapshot and returns structured per-row reconciliation errors
 * (#783). Duplicate ids/labels are reported as `duplicated` rather than
 * `rejected`.
 */
export function collectSnapshotReconciliation(
  snapshot: ContractExportSnapshot,
): ImportReconciliationSummary {
  const errors: ImportReconciliationRow[] = []
  const seenIds = new Set<string>()
  const seenLabels = new Set<string>()
  let accepted = 0
  let duplicated = 0
  let rejected = 0

  const requiredKeys: (keyof StoredContractExport)[] = [
    'id',
    'label',
    'contract_id',
    'network',
    'rules',
    'webhook_url',
  ]

  snapshot.contracts.forEach((contract, index) => {
    const row = index + 1
    const identifier = safeIdentifier(contract)
    let rowRejected = false

    for (const key of requiredKeys) {
      if (contract[key] === undefined || contract[key] === null) {
        rowRejected = true
        errors.push({
          row,
          identifier,
          field: String(key),
          reason: `missing required field "${String(key)}"`,
          suggestedFix: `Provide a value for "${String(key)}"`,
        })
      }
    }

    if (
      contract.network !== undefined &&
      contract.network !== null &&
      !VALID_NETWORKS.includes(contract.network)
    ) {
      rowRejected = true
      errors.push({
        row,
        identifier,
        field: 'network',
        reason: `unknown network "${maskSecretValue(contract.network)}"`,
        suggestedFix: `Use one of: ${VALID_NETWORKS.join(', ')}`,
      })
    }

    if (rowRejected) {
      rejected += 1
      return
    }

    const id = String(contract.id)
    const label = String(contract.label)
    if (seenIds.has(id)) {
      duplicated += 1
      errors.push({
        row,
        identifier,
        field: 'id',
        reason: `duplicate contract id "${maskSecretValue(id)}"`,
        suggestedFix: 'Remove the duplicate row or assign a unique id',
      })
      return
    }
    if (seenLabels.has(label)) {
      duplicated += 1
      errors.push({
        row,
        identifier,
        field: 'label',
        reason: `duplicate contract label "${maskSecretValue(label)}"`,
        suggestedFix: 'Rename the label so it is unique',
      })
      return
    }

    seenIds.add(id)
    seenLabels.add(label)
    accepted += 1
  })

  return { accepted, duplicated, rejected, errors }
}

/**
 * Builds downloadable reconciliation report rows for a JSON snapshot import.
 * Rows match the shared `ImportReconciliationRow` shape used by the CSV flow.
 */
export function buildSnapshotReconciliationReport(
  snapshot: ContractExportSnapshot,
): ImportReconciliationSummary {
  return collectSnapshotReconciliation(snapshot)
}

/**
 * Restore a snapshot by writing all contracts back to localStorage.
 * Overwrites any existing contracts data.
 */
export function restoreContractSnapshot(
  snapshot: ContractExportSnapshot,
  storageKey: string = STORAGE_KEYS.CONTRACTS,
): void {
  localStorage.setItem(storageKey, JSON.stringify(snapshot.contracts))
}

/** Encrypted export envelope — the file format produced when a password is supplied. */
export interface EncryptedExportEnvelope {
  encrypted: true;
  version: typeof SNAPSHOT_VERSION;
  salt: string; // base64
  iv: string; // base64
  ciphertext: string; // base64
}

const PBKDF2_ITERATIONS = 100_000;

function bufToBase64(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function base64ToBuf(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypts a contract snapshot with a password using AES-GCM, keyed via
 * PBKDF2. Returns a JSON string of the encrypted envelope, suitable for
 * writing to a file for sharing.
 */
export async function exportContractsEncrypted(
  password: string,
  storageKey?: string,
): Promise<string> {
  const json = exportContractsAsJson(storageKey);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(json),
  );
  const envelope: EncryptedExportEnvelope = {
    encrypted: true,
    version: SNAPSHOT_VERSION,
    salt: bufToBase64(salt.buffer),
    iv: bufToBase64(iv.buffer),
    ciphertext: bufToBase64(ciphertext),
  };
  return JSON.stringify(envelope, null, 2);
}

/** Returns true if the given parsed JSON looks like an encrypted export envelope. */
export function isEncryptedExport(value: unknown): value is EncryptedExportEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as EncryptedExportEnvelope).encrypted === true &&
    typeof (value as EncryptedExportEnvelope).salt === 'string' &&
    typeof (value as EncryptedExportEnvelope).iv === 'string' &&
    typeof (value as EncryptedExportEnvelope).ciphertext === 'string'
  );
}

/**
 * Decrypts an encrypted export envelope (as produced by
 * `exportContractsEncrypted`) back into a validated snapshot. Throws if the
 * password is wrong or the data is corrupt.
 */
export async function decryptContractSnapshot(
  json: string,
  password: string,
): Promise<ContractExportSnapshot> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid JSON: cannot parse encrypted export');
  }
  if (!isEncryptedExport(parsed)) {
    throw new Error('Invalid encrypted export format');
  }
  const salt = new Uint8Array(base64ToBuf(parsed.salt));
  const iv = new Uint8Array(base64ToBuf(parsed.iv));
  const key = await deriveKey(password, salt);
  let plaintextBuf: ArrayBuffer;
  try {
    plaintextBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      base64ToBuf(parsed.ciphertext),
    );
  } catch {
    throw new Error('Incorrect password or corrupted export file');
  }
  const plaintext = new TextDecoder().decode(plaintextBuf);
  return parseContractSnapshot(plaintext);
}
