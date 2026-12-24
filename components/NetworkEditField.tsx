'use client';

import React, { useState } from 'react';
import { verifyContractOnNetwork } from '@/lib/stellar';

export type StellarNetwork = 'mainnet' | 'testnet' | 'futurenet';

interface NetworkEditFieldProps {
  currentNetwork: StellarNetwork;
  onNetworkChange: (network: StellarNetwork) => void | Promise<void>;
  disabled?: boolean;
  /** Contract ID to validate against the newly selected network before saving (issue #627). */
  contractId?: string;
}

const NETWORK_OPTIONS: { value: StellarNetwork; label: string }[] = [
  { value: 'mainnet',   label: 'Mainnet (Public)' },
  { value: 'testnet',   label: 'Testnet'           },
  { value: 'futurenet', label: 'Futurenet'         },
];

const CAUTION_MESSAGES: Record<StellarNetwork, string> = {
  mainnet:
    'Switching to Mainnet: alert rules and duplicate-detection history are network-scoped. ' +
    'Existing alerts may not match mainnet transactions until re-evaluated.',
  testnet:
    'Switching to Testnet: this contract will no longer watch mainnet activity. ' +
    'Duplicate-detection context will reset.',
  futurenet:
    'Switching to Futurenet: this is an experimental network. ' +
    'Alert history and duplicate detection will be cleared.',
};

const EXPLORER_LABELS: Record<StellarNetwork, string> = {
  mainnet: 'Stellar Expert (Public network)',
  testnet: 'Stellar Expert (Test network)',
  futurenet: 'Stellar Expert (Futurenet)',
};

const PASSPHRASE_WARNINGS: Record<StellarNetwork, string> = {
  mainnet: 'Transactions must be signed with the Public network passphrase.',
  testnet: 'Transactions must be signed with the Test SDF Network passphrase.',
  futurenet: 'Transactions must be signed with the Test SDF Future Network passphrase.',
};

const ALERT_HISTORY_NOTES: Record<StellarNetwork, string> = {
  mainnet: 'Alert history from the previous network stays queryable by its prior network context.',
  testnet: 'Alert history from the previous network stays queryable by its prior network context.',
  futurenet: 'Alert history from the previous network stays queryable by its prior network context.',
};

function consequenceList(network: StellarNetwork): string[] {
  return [
    `Explorer links will point to ${EXPLORER_LABELS[network]}.`,
    `Network passphrase warning: ${PASSPHRASE_WARNINGS[network]}`,
    `Alert history continuity: ${ALERT_HISTORY_NOTES[network]}`,
  ];
}

export function NetworkEditField({
  currentNetwork,
  onNetworkChange,
  disabled = false,
  contractId,
}: NetworkEditFieldProps) {
  const [editing, setEditing]         = useState(false);
  const [pendingNetwork, setPending]  = useState<StellarNetwork | null>(null);
  const [saving, setSaving]           = useState(false);
  const [showWarning, setShowWarning] = useState(false);
  const [checkingContract, setCheckingContract] = useState(false);
  const [contractNotFound, setContractNotFound] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [mainnetConfirmed, setMainnetConfirmed] = useState(false);

  function handleSelectChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const selected = e.target.value as StellarNetwork;
    if (selected === currentNetwork) return;
    setPending(selected);
    setShowWarning(true);
    setContractNotFound(false);
    setVerificationError(null);
    setMainnetConfirmed(false);
  }

  async function handleConfirm() {
    if (!pendingNetwork) return;
    if (pendingNetwork === 'mainnet' && !mainnetConfirmed) return;
    setSaving(true);
    if (contractId) {
      setCheckingContract(true);
      setContractNotFound(false);
      setVerificationError(null);
      const result = await verifyContractOnNetwork(contractId, pendingNetwork);
      setCheckingContract(false);
      if (!result.exists) {
        setContractNotFound(true);
        setVerificationError(
          result.error ??
            `Contract ${contractId} was not found on ${pendingNetwork}. ` +
              `Deploy it there first, or pick a network where it already exists.`,
        );
        setSaving(false);
        return;
      }
    }
    try {
      await onNetworkChange(pendingNetwork);
    } finally {
      setSaving(false);
      setShowWarning(false);
      setPending(null);
      setMainnetConfirmed(false);
      setEditing(false);
    }
  }

  function handleCancel() {
    setPending(null);
    setShowWarning(false);
    setContractNotFound(false);
    setVerificationError(null);
    setMainnetConfirmed(false);
  }

  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-foreground capitalize">
          {currentNetwork}
        </span>
        {!disabled && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs text-primary hover:underline"
            aria-label="Edit network"
          >
            Edit
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <select
          defaultValue={currentNetwork}
          onChange={handleSelectChange}
          disabled={saving}
          className="rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label="Select network"
        >
          {NETWORK_OPTIONS.map(opt => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => {
            setEditing(false);
            setPending(null);
            setShowWarning(false);
            setMainnetConfirmed(false);
            setVerificationError(null);
          }}
          className="text-xs text-muted-foreground hover:text-foreground"
          aria-label="Cancel network edit"
        >
          Cancel
        </button>
      </div>

      {showWarning && pendingNetwork && (
        <div
          role="alertdialog"
          aria-modal="false"
          aria-labelledby="network-warning-title"
          aria-describedby="network-warning-desc"
          className="rounded-md border border-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 p-4 space-y-3"
        >
          <div className="flex items-start gap-2">
            <span aria-hidden="true" className="text-yellow-600 text-lg leading-none mt-0.5">⚠</span>
            <div>
              <p
                id="network-warning-title"
                className="text-sm font-semibold text-yellow-900 dark:text-yellow-300"
              >
                Network change warning
              </p>
              <p
                id="network-warning-desc"
                className="mt-1 text-xs text-yellow-800 dark:text-yellow-400"
              >
                {CAUTION_MESSAGES[pendingNetwork]}
              </p>
              <ul className="mt-2 list-disc pl-4 text-xs text-yellow-800 dark:text-yellow-400 space-y-1">
                {consequenceList(pendingNetwork).map(item => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
          {pendingNetwork === 'mainnet' && (
            <label className="flex items-start gap-2 text-xs text-yellow-900 dark:text-yellow-300">
              <input
                type="checkbox"
                checked={mainnetConfirmed}
                onChange={e => setMainnetConfirmed(e.target.checked)}
                disabled={saving}
                className="mt-0.5"
              />
              <span>
                I understand this contract will switch to Mainnet and confirm the network-scoped
                consequences above.
              </span>
            </label>
          )}
          {contractNotFound && (
            <div role="alert" className="rounded-md border border-red-400 bg-red-50 dark:bg-red-900/20 p-3">
              <p className="text-xs font-medium text-red-800 dark:text-red-300">
                {verificationError ??
                  `Contract not found on ${pendingNetwork}. It will not be watchable until it is deployed there.`}
              </p>
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={handleCancel}
              disabled={saving}
              className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted transition-colors"
            >
              Keep current
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={saving || (pendingNetwork === 'mainnet' && !mainnetConfirmed)}
              aria-label={`Confirm switch to ${pendingNetwork}`}
              className="rounded-md bg-yellow-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-yellow-600 transition-colors disabled:opacity-50"
            >
              {checkingContract ? 'Checking contract…' : saving ? 'Saving…' : `Switch to ${pendingNetwork}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default NetworkEditField;
