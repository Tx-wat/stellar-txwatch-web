import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import AlertPayloadInspector from '../components/AlertPayloadInspector';
import type { NormalizedAlert } from '../types/alerts';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const baseAlert: NormalizedAlert = {
  id: 'alert-001',
  type: 'transaction.flagged',
  severity: 'high',
  createdAt: '2024-01-15T10:30:00.000Z',
  identity: {
    accountId: 'acct_12345',
    customerId: 'cust_98765',
    email: 'jane.doe@example.com',
    ipAddress: '203.0.113.42',
  },
  transaction: {
    transactionId: 'txn_abc123',
    merchantId: 'merch_555',
    merchantName: 'Acme Coffee Co.',
    status: 'pending',
    currency: 'USD',
  },
  amounts: {
    amount: 12500,
    fee: 350,
    net: 12150,
    currency: 'USD',
  },
  delivery: {
    channel: 'webhook',
    destination: 'https://hooks.example.com/alerts',
    attempts: 2,
    lastAttemptAt: '2024-01-15T10:31:00.000Z',
    status: 'delivered',
  },
  secrets: {
    apiKey: 'test-api-key-placeholder',
    webhookSecret: 'test-webhook-secret-placeholder',
  },
};

const batchedMemberAlert: NormalizedAlert = {
  id: 'alert-002',
  type: 'transaction.batch.flagged',
  severity: 'medium',
  createdAt: '2024-01-16T08:00:00.000Z',
  identity: {
    accountId: 'acct_67890',
    customerId: 'cust_11111',
    email: 'batch.user@example.com',
    ipAddress: '198.51.100.7',
  },
  transaction: {
    transactionId: 'txn_batch_001',
    merchantId: 'merch_777',
    merchantName: 'Batch Merchant LLC',
    status: 'settled',
    currency: 'EUR',
  },
  amounts: {
    amount: 5000,
    fee: 100,
    net: 4900,
    currency: 'EUR',
  },
  delivery: {
    channel: 'email',
    destination: 'ops@example.com',
    attempts: 1,
    lastAttemptAt: '2024-01-16T08:01:00.000Z',
    status: 'delivered',
  },
  batch: {
    batchId: 'batch_999',
    memberIndex: 3,
    memberCount: 10,
    members: [
      {
        transactionId: 'txn_batch_001',
        amount: 5000,
        currency: 'EUR',
        status: 'settled',
      },
      {
        transactionId: 'txn_batch_002',
        amount: 2500,
        currency: 'EUR',
        status: 'settled',
      },
    ],
  },
  secrets: {
    apiKey: 'test-api-key-placeholder',
    webhookSecret: 'test-webhook-secret-placeholder',
  },
};

const alertWithUnknownFields: NormalizedAlert = {
  ...baseAlert,
  id: 'alert-003',
  experimentalFlag: true,
  futureField: { nested: 'value', count: 42 },
  legacyMetadata: 'some-legacy-value',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DOCUMENTED_GROUPS = ['Identity', 'Transaction', 'Amounts', 'Delivery'];

function getCopyButton(): HTMLElement {
  return screen.getByRole('button', { name: /copy/i });
}

function parseCopiedJson(raw: string): Record<string, unknown> {
  return JSON.parse(raw) as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AlertPayloadInspector', () => {
  describe('documented groups', () => {
    it('renders all documented groups for a standard fixture payload', () => {
      render(<AlertPayloadInspector alert={baseAlert} />);

      DOCUMENTED_GROUPS.forEach((group) => {
        expect(screen.getByText(group)).toBeInTheDocument();
      });
    });

    it('renders identity fields', () => {
      render(<AlertPayloadInspector alert={baseAlert} />);

      expect(screen.getByText('acct_12345')).toBeInTheDocument();
      expect(screen.getByText('cust_98765')).toBeInTheDocument();
      expect(screen.getByText('jane.doe@example.com')).toBeInTheDocument();
      expect(screen.getByText('203.0.113.42')).toBeInTheDocument();
    });

    it('renders transaction fields', () => {
      render(<AlertPayloadInspector alert={baseAlert} />);

      expect(screen.getByText('txn_abc123')).toBeInTheDocument();
      expect(screen.getByText('merch_555')).toBeInTheDocument();
      expect(screen.getByText('Acme Coffee Co.')).toBeInTheDocument();
      expect(screen.getByText('pending')).toBeInTheDocument();
    });

    it('renders amounts fields', () => {
      render(<AlertPayloadInspector alert={baseAlert} />);

      expect(screen.getByText('12500')).toBeInTheDocument();
      expect(screen.getByText('350')).toBeInTheDocument();
      expect(screen.getByText('12150')).toBeInTheDocument();
    });

    it('renders delivery fields', () => {
      render(<AlertPayloadInspector alert={baseAlert} />);

      expect(screen.getByText('webhook')).toBeInTheDocument();
      expect(screen.getByText('https://hooks.example.com/alerts')).toBeInTheDocument();
      expect(screen.getByText('delivered')).toBeInTheDocument();
    });

    it('renders all documented groups for a batched-member fixture payload', () => {
      render(<AlertPayloadInspector alert={batchedMemberAlert} />);

      DOCUMENTED_GROUPS.forEach((group) => {
        expect(screen.getByText(group)).toBeInTheDocument();
      });
    });

    it('renders batched-member details', () => {
      render(<AlertPayloadInspector alert={batchedMemberAlert} />);

      expect(screen.getByText('batch_999')).toBeInTheDocument();
      expect(screen.getByText('txn_batch_001')).toBeInTheDocument();
      expect(screen.getByText('txn_batch_002')).toBeInTheDocument();
    });
  });

  describe('raw JSON copy action', () => {
    let writeTextMock: jest.Mock;

    beforeEach(() => {
      writeTextMock = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: writeTextMock },
        configurable: true,
      });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('copies raw JSON matching the fixture byte-wise modulo masked secret fields', async () => {
      render(<AlertPayloadInspector alert={baseAlert} />);

      fireEvent.click(getCopyButton());

      await waitFor(() => {
        expect(writeTextMock).toHaveBeenCalledTimes(1);
      });

      const copiedRaw = writeTextMock.mock.calls[0][0] as string;
      const copied = parseCopiedJson(copiedRaw);

      // Secret fields must be masked, never copied verbatim.
      expect(copiedRaw).not.toContain('test-api-key-placeholder');
      expect(copiedRaw).not.toContain('test-webhook-secret-placeholder');

      // Everything else must match the fixture exactly.
      const expected = JSON.parse(JSON.stringify(baseAlert)) as Record<string, unknown>;
      const expectedSecrets = expected.secrets as Record<string, unknown>;
      Object.keys(expectedSecrets).forEach((key) => {
        expectedSecrets[key] = copied.secrets
          ? (copied.secrets as Record<string, unknown>)[key]
          : undefined;
      });

      expect(copied).toEqual(expected);
    });

    it('copies raw JSON for batched-member payloads with secrets masked', async () => {
      render(<AlertPayloadInspector alert={batchedMemberAlert} />);

      fireEvent.click(getCopyButton());

      await waitFor(() => {
        expect(writeTextMock).toHaveBeenCalledTimes(1);
      });

      const copiedRaw = writeTextMock.mock.calls[0][0] as string;
      const copied = parseCopiedJson(copiedRaw);

      expect(copiedRaw).not.toContain('test-api-key-placeholder');
      expect(copiedRaw).not.toContain('test-webhook-secret-placeholder');

      const expected = JSON.parse(JSON.stringify(batchedMemberAlert)) as Record<string, unknown>;
      const expectedSecrets = expected.secrets as Record<string, unknown>;
      Object.keys(expectedSecrets).forEach((key) => {
        expectedSecrets[key] = copied.secrets
          ? (copied.secrets as Record<string, unknown>)[key]
          : undefined;
      });

      expect(copied).toEqual(expected);
    });

    it('preserves unknown fields in the copied raw JSON', async () => {
      render(<AlertPayloadInspector alert={alertWithUnknownFields} />);

      fireEvent.click(getCopyButton());

      await waitFor(() => {
        expect(writeTextMock).toHaveBeenCalledTimes(1);
      });

      const copiedRaw = writeTextMock.mock.calls[0][0] as string;
      const copied = parseCopiedJson(copiedRaw);

      expect(copied.experimentalFlag).toBe(true);
      expect(copied.futureField).toEqual({ nested: 'value', count: 42 });
      expect(copied.legacyMetadata).toBe('some-legacy-value');
    });
  });

  describe('unknown fields fallback section', () => {
    it('lists unknown fields under the raw section instead of dropping them', () => {
      render(<AlertPayloadInspector alert={alertWithUnknownFields} />);

      const rawSection = screen.getByTestId('alert-payload-raw-section');
      expect(rawSection).toBeInTheDocument();

      expect(rawSection).toHaveTextContent('experimentalFlag');
      expect(rawSection).toHaveTextContent('futureField');
      expect(rawSection).toHaveTextContent('legacyMetadata');
    });

    it('does not render the raw section when there are no unknown fields', () => {
      render(<AlertPayloadInspector alert={baseAlert} />);

      expect(screen.queryByTestId('alert-payload-raw-section')).not.toBeInTheDocument();
    });

    it('renders unknown fields alongside documented groups', () => {
      render(<AlertPayloadInspector alert={alertWithUnknownFields} />);

      DOCUMENTED_GROUPS.forEach((group) => {
        expect(screen.getByText(group)).toBeInTheDocument();
      });

      expect(screen.getByTestId('alert-payload-raw-section')).toBeInTheDocument();
    });
  });
});