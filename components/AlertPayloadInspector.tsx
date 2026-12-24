import React, { useCallback, useMemo, useState } from 'react';

export interface AlertPayload {
  label?: string;
  contract_id?: string;
  network?: string;
  rule_triggered?: string;
  rule_name?: string;
  transaction_hash?: string;
  function_name?: string;
  timestamp?: string | number;
  horizon_link?: string;
  amount?: string | number;
  delivery_status?: string;
  delivery_retry_count?: number;
  delivery_last_attempt?: string | number;
  delivery_ms?: number;
  members?: AlertPayload[];
  [key: string]: unknown;
}

interface FieldDef {
  key: string;
  label: string;
  glossaryKey: string;
}

interface GroupDef {
  id: string;
  title: string;
  fields: FieldDef[];
}

const GROUPS: GroupDef[] = [
  {
    id: 'identity',
    title: 'Identity',
    fields: [
      { key: 'label', label: 'Label', glossaryKey: 'label' },
      { key: 'contract_id', label: 'Contract ID', glossaryKey: 'contract_id' },
      { key: 'network', label: 'Network', glossaryKey: 'network' },
      { key: 'rule_triggered', label: 'Rule Triggered', glossaryKey: 'rule_triggered' },
      { key: 'rule_name', label: 'Rule Name', glossaryKey: 'rule_name' },
    ],
  },
  {
    id: 'transaction',
    title: 'Transaction',
    fields: [
      { key: 'transaction_hash', label: 'Transaction Hash', glossaryKey: 'transaction_hash' },
      { key: 'function_name', label: 'Function Name', glossaryKey: 'function_name' },
      { key: 'timestamp', label: 'Timestamp', glossaryKey: 'timestamp' },
      { key: 'horizon_link', label: 'Horizon Link', glossaryKey: 'horizon_link' },
    ],
  },
  {
    id: 'amounts',
    title: 'Amounts',
    fields: [{ key: 'amount', label: 'Amount', glossaryKey: 'amount' }],
  },
  {
    id: 'delivery',
    title: 'Delivery',
    fields: [
      { key: 'delivery_status', label: 'Delivery Status', glossaryKey: 'delivery_status' },
      { key: 'delivery_retry_count', label: 'Delivery Retry Count', glossaryKey: 'delivery_retry_count' },
      { key: 'delivery_last_attempt', label: 'Delivery Last Attempt', glossaryKey: 'delivery_last_attempt' },
      { key: 'delivery_ms', label: 'Delivery Latency (ms)', glossaryKey: 'delivery_ms' },
    ],
  },
];

const DOCUMENTED_KEYS = new Set<string>([
  ...GROUPS.flatMap((g) => g.fields.map((f) => f.key)),
  'members',
]);

const SECRET_KEY_PATTERN = /secret|token|key/i;
const MASK = '***';

const GLOSSARY: Record<string, string> = {
  label: 'Human-readable name assigned to this alert rule or contract.',
  contract_id: 'Unique identifier of the contract that produced the event.',
  network: 'Stellar network where the contract is deployed (e.g. mainnet, testnet).',
  rule_triggered: 'Identifier of the alert rule that matched this event.',
  rule_name: 'Display name of the alert rule that matched this event.',
  transaction_hash: 'Hash of the Stellar transaction that triggered the alert.',
  function_name: 'Contract function invoked in the triggering transaction.',
  timestamp: 'Time the event was observed, in ISO 8601 format.',
  horizon_link: 'Link to the transaction on Horizon for further inspection.',
  amount: 'Amount involved in the transaction, as reported by the contract event.',
  delivery_status: 'Current delivery state of the alert notification.',
  delivery_retry_count: 'Number of delivery attempts made after the initial failure.',
  delivery_last_attempt: 'Timestamp of the most recent delivery attempt.',
  delivery_ms: 'Time taken to deliver the alert, in milliseconds.',
};

function maskSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(maskSecrets);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY_PATTERN.test(k) ? MASK : maskSecrets(v);
    }
    return out;
  }
  return value;
}

function serializeMasked(payload: AlertPayload): string {
  return JSON.stringify(maskSecrets(payload), null, 2);
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function getUnknownFields(payload: AlertPayload): Record<string, unknown> {
  const unknown: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (!DOCUMENTED_KEYS.has(k)) {
      unknown[k] = v;
    }
  }
  return unknown;
}

interface FieldRowProps {
  field: FieldDef;
  value: unknown;
}

function FieldRow({ field, value }: FieldRowProps) {
  const [showTip, setShowTip] = useState(false);
  const tip = GLOSSARY[field.glossaryKey] ?? field.label;

  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <div className="flex items-center gap-1.5 text-slate-500">
        <span>{field.label}</span>
        <span className="relative inline-flex">
          <button
            type="button"
            aria-label={`About ${field.label}`}
            className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[10px] leading-none text-slate-500 hover:border-slate-400 hover:text-slate-700"
            onMouseEnter={() => setShowTip(true)}
            onMouseLeave={() => setShowTip(false)}
            onFocus={() => setShowTip(true)}
            onBlur={() => setShowTip(false)}
            onClick={() => setShowTip((s) => !s)}
          >
            ?
          </button>
          {showTip && (
            <span
              role="tooltip"
              className="absolute left-1/2 top-full z-10 mt-1 w-56 -translate-x-1/2 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
            >
              {tip}
            </span>
          )}
        </span>
      </div>
      <span className="break-all text-right font-mono text-slate-800">{formatValue(value)}</span>
    </div>
  );
}

interface PayloadGroupsProps {
  payload: AlertPayload;
}

function PayloadGroups({ payload }: PayloadGroupsProps) {
  return (
    <div className="space-y-4">
      {GROUPS.map((group) => {
        const presentFields = group.fields.filter((f) => payload[f.key] !== undefined);
        if (presentFields.length === 0) return null;
        return (
          <section key={group.id} aria-label={group.title} className="rounded-md border border-slate-200">
            <h4 className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              {group.title}
            </h4>
            <div className="divide-y divide-slate-100 px-3">
              {presentFields.map((field) => (
                <FieldRow key={field.key} field={field} value={payload[field.key]} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

interface UnknownFieldsSectionProps {
  payload: AlertPayload;
}

function UnknownFieldsSection({ payload }: UnknownFieldsSectionProps) {
  const unknown = useMemo(() => getUnknownFields(payload), [payload]);
  const entries = Object.entries(unknown);
  if (entries.length === 0) return null;

  return (
    <section aria-label="Raw / Unknown fields" className="rounded-md border border-amber-200">
      <h4 className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700">
        Raw / Unknown fields
      </h4>
      <div className="divide-y divide-amber-100 px-3">
        {entries.map(([k, v]) => (
          <div key={k} className="flex items-start justify-between gap-4 py-1.5 text-sm">
            <span className="font-mono text-slate-500">{k}</span>
            <span className="break-all text-right font-mono text-slate-800">{formatValue(v)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export interface AlertPayloadInspectorProps {
  payload: AlertPayload;
  defaultExpanded?: boolean;
  className?: string;
}

export default function AlertPayloadInspector({
  payload,
  defaultExpanded = false,
  className = '',
}: AlertPayloadInspectorProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);

  const members = useMemo(() => {
    if (Array.isArray(payload.members) && payload.members.length > 0) {
      return payload.members;
    }
    return null;
  }, [payload]);

  const handleCopy = useCallback(async () => {
    const text = serializeMasked(payload);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, [payload]);

  return (
    <div className={`rounded-lg border border-slate-200 bg-white ${className}`}>
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((s) => !s)}
          className="flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900"
        >
          <span
            aria-hidden="true"
            className={`inline-block transition-transform ${expanded ? 'rotate-90' : ''}`}
          >
            ▸
          </span>
          Alert payload
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          {copied ? 'Copied' : 'Copy raw JSON'}
        </button>
      </div>

      {expanded && (
        <div className="space-y-4 border-t border-slate-200 px-3 py-3">
          {members ? (
            <div className="space-y-4">
              {members.map((member, idx) => (
                <div key={idx} className="space-y-3 rounded-md border border-slate-200 p-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Member {idx + 1}
                  </h3>
                  <PayloadGroups payload={member} />
                  <UnknownFieldsSection payload={member} />
                </div>
              ))}
            </div>
          ) : (
            <>
              <PayloadGroups payload={payload} />
              <UnknownFieldsSection payload={payload} />
            </>
          )}
        </div>
      )}
    </div>
  );
}