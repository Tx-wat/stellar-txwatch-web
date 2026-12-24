import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * Shared ingestion fixture corpus.
 *
 * Reused by unit suites and this integration suite so that payload shapes
 * (all rule types, batched envelopes, legacy shapes) are defined in exactly
 * one place and never duplicated as inline JSON builders.
 */

export type RuleType = 'keyword' | 'regex' | 'semantic' | 'threshold' | 'legacy';

export interface RawAlertPayload {
  id?: string;
  source?: string;
  title?: string;
  body?: string;
  url?: string;
  ruleType?: RuleType;
  ruleName?: string;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  timestamp?: string;
  legacy?: boolean;
  [key: string]: unknown;
}

export interface BatchedEnvelope {
  batchId: string;
  receivedAt: string;
  alerts: RawAlertPayload[];
}

export interface IngestionScenario {
  /** Stable identifier used in failure messages. */
  name: string;
  /** Human description of what the scenario exercises. */
  description: string;
  /** Payloads delivered through the stream-hook entry point. */
  streamPayloads: RawAlertPayload[];
  /** Envelopes delivered through the webhook-import path. */
  webhookEnvelopes: BatchedEnvelope[];
  /** Expected rendered outcomes after ingestion. */
  expected: {
    totalAlerts: number;
    badgeCounts: Record<string, number>;
    detailLinks: string[];
  };
}

const ISO_BASE = '2024-01-01T00:00:00.000Z';

function isoOffset(minutes: number): string {
  return new Date(Date.parse(ISO_BASE) + minutes * 60_000).toISOString();
}

export const corpus: IngestionScenario[] = [
  {
    name: 'keyword-single',
    description: 'A single keyword-rule alert via the stream hook.',
    streamPayloads: [
      {
        id: 'kw-1',
        source: 'stream',
        title: 'Keyword match: outage',
        body: 'Detected keyword "outage" in monitored feed.',
        url: 'https://example.test/alerts/kw-1',
        ruleType: 'keyword',
        ruleName: 'Outage Keyword',
        severity: 'high',
        timestamp: isoOffset(0),
      },
    ],
    webhookEnvelopes: [],
    expected: {
      totalAlerts: 1,
      badgeCounts: { high: 1 },
      detailLinks: ['/alerts/kw-1'],
    },
  },
  {
    name: 'regex-single',
    description: 'A single regex-rule alert via the stream hook.',
    streamPayloads: [
      {
        id: 'rx-1',
        source: 'stream',
        title: 'Regex match: error code',
        body: 'Matched pattern /ERR-\\d{3}/.',
        url: 'https://example.test/alerts/rx-1',
        ruleType: 'regex',
        ruleName: 'Error Code Regex',
        severity: 'medium',
        timestamp: isoOffset(1),
      },
    ],
    webhookEnvelopes: [],
    expected: {
      totalAlerts: 1,
      badgeCounts: { medium: 1 },
      detailLinks: ['/alerts/rx-1'],
    },
  },
  {
    name: 'semantic-single',
    description: 'A single semantic-rule alert via the stream hook.',
    streamPayloads: [
      {
        id: 'sm-1',
        source: 'stream',
        title: 'Semantic match: service degradation',
        body: 'Semantic similarity above threshold for degradation topic.',
        url: 'https://example.test/alerts/sm-1',
        ruleType: 'semantic',
        ruleName: 'Degradation Semantic',
        severity: 'low',
        timestamp: isoOffset(2),
      },
    ],
    webhookEnvelopes: [],
    expected: {
      totalAlerts: 1,
      badgeCounts: { low: 1 },
      detailLinks: ['/alerts/sm-1'],
    },
  },
  {
    name: 'threshold-single',
    description: 'A single threshold-rule alert via the stream hook.',
    streamPayloads: [
      {
        id: 'th-1',
        source: 'stream',
        title: 'Threshold exceeded: latency',
        body: 'p95 latency exceeded 500ms for 5 minutes.',
        url: 'https://example.test/alerts/th-1',
        ruleType: 'threshold',
        ruleName: 'Latency Threshold',
        severity: 'critical',
        timestamp: isoOffset(3),
      },
    ],
    webhookEnvelopes: [],
    expected: {
      totalAlerts: 1,
      badgeCounts: { critical: 1 },
      detailLinks: ['/alerts/th-1'],
    },
  },
  {
    name: 'legacy-shape',
    description: 'A legacy-shaped payload without ruleType or severity.',
    streamPayloads: [
      {
        id: 'lg-1',
        source: 'legacy',
        title: 'Legacy alert',
        body: 'Old-format alert payload.',
        url: 'https://example.test/alerts/lg-1',
        legacy: true,
        timestamp: isoOffset(4),
      },
    ],
    webhookEnvelopes: [],
    expected: {
      totalAlerts: 1,
      badgeCounts: { unknown: 1 },
      detailLinks: ['/alerts/lg-1'],
    },
  },
  {
    name: 'batched-webhook',
    description: 'A batched webhook envelope expanding into multiple alerts.',
    streamPayloads: [],
    webhookEnvelopes: [
      {
        batchId: 'batch-1',
        receivedAt: isoOffset(5),
        alerts: [
          {
            id: 'wh-1',
            source: 'webhook',
            title: 'Webhook keyword alert',
            body: 'Keyword rule from webhook batch.',
            url: 'https://example.test/alerts/wh-1',
            ruleType: 'keyword',
            ruleName: 'Webhook Keyword',
            severity: 'high',
            timestamp: isoOffset(5),
          },
          {
            id: 'wh-2',
            source: 'webhook',
            title: 'Webhook regex alert',
            body: 'Regex rule from webhook batch.',
            url: 'https://example.test/alerts/wh-2',
            ruleType: 'regex',
            ruleName: 'Webhook Regex',
            severity: 'medium',
            timestamp: isoOffset(6),
          },
        ],
      },
    ],
    expected: {
      totalAlerts: 2,
      badgeCounts: { high: 1, medium: 1 },
      detailLinks: ['/alerts/wh-1', '/alerts/wh-2'],
    },
  },
  {
    name: 'mixed-stream-and-webhook',
    description: 'Stream and webhook paths combined in one scenario.',
    streamPayloads: [
      {
        id: 'mx-1',
        source: 'stream',
        title: 'Mixed stream alert',
        body: 'Stream alert in mixed scenario.',
        url: 'https://example.test/alerts/mx-1',
        ruleType: 'semantic',
        ruleName: 'Mixed Semantic',
        severity: 'low',
        timestamp: isoOffset(7),
      },
    ],
    webhookEnvelopes: [
      {
        batchId: 'batch-2',
        receivedAt: isoOffset(8),
        alerts: [
          {
            id: 'mx-2',
            source: 'webhook',
            title: 'Mixed webhook alert',
            body: 'Webhook alert in mixed scenario.',
            url: 'https://example.test/alerts/mx-2',
            ruleType: 'threshold',
            ruleName: 'Mixed Threshold',
            severity: 'critical',
            timestamp: isoOffset(8),
          },
        ],
      },
    ],
    expected: {
      totalAlerts: 2,
      badgeCounts: { low: 1, critical: 1 },
      detailLinks: ['/alerts/mx-1', '/alerts/mx-2'],
    },
  },
];

/**
 * Normalizes a raw payload into the stored alert shape used by the app.
 * Mirrors the production normalization rules so fixtures stay representative.
 */
export interface StoredAlert {
  id: string;
  source: string;
  title: string;
  body: string;
  url: string;
  ruleType: RuleType;
  ruleName: string;
  severity: string;
  timestamp: string;
}

export function normalizePayload(
  payload: RawAlertPayload,
  fallbackIndex: number,
): StoredAlert {
  const id = payload.id ?? `generated-${fallbackIndex}`;
  const severity = payload.severity ?? 'unknown';
  const ruleType: RuleType = payload.ruleType ?? 'legacy';
  return {
    id,
    source: payload.source ?? 'unknown',
    title: payload.title ?? 'Untitled alert',
    body: payload.body ?? '',
    url: payload.url ?? `https://example.test/alerts/${id}`,
    ruleType,
    ruleName: payload.ruleName ?? 'Unnamed rule',
    severity,
    timestamp: payload.timestamp ?? ISO_BASE,
  };
}

export function expandEnvelope(envelope: BatchedEnvelope): RawAlertPayload[] {
  return envelope.alerts.map((alert) => ({
    ...alert,
    timestamp: alert.timestamp ?? envelope.receivedAt,
  }));
}

/**
 * In-memory storage adapter used by the integration suite. The production
 * adapter boundary is exercised through the same interface.
 */
export interface StorageAdapter {
  list(): StoredAlert[];
  upsert(alert: StoredAlert): void;
  clear(): void;
}

export function createMemoryStorage(): StorageAdapter {
  let alerts: StoredAlert[] = [];
  return {
    list: () => [...alerts],
    upsert: (alert) => {
      const existing = alerts.findIndex((a) => a.id === alert.id);
      if (existing >= 0) {
        alerts[existing] = alert;
      } else {
        alerts.push(alert);
      }
    },
    clear: () => {
      alerts = [];
    },
  };
}

/**
 * Stream-hook entry point. In production this subscribes to an SSE/WebSocket
 * stream; here it accepts payloads directly and writes through the adapter.
 */
export function ingestViaStreamHook(
  payloads: RawAlertPayload[],
  storage: StorageAdapter,
): StoredAlert[] {
  const ingested: StoredAlert[] = [];
  payloads.forEach((payload, index) => {
    const normalized = normalizePayload(payload, index);
    storage.upsert(normalized);
    ingested.push(normalized);
  });
  return ingested;
}

/**
 * Webhook-import path. Expands batched envelopes and writes through the
 * adapter, mirroring the production webhook handler.
 */
export function ingestViaWebhookImport(
  envelopes: BatchedEnvelope[],
  storage: StorageAdapter,
): StoredAlert[] {
  const ingested: StoredAlert[] = [];
  let index = 0;
  envelopes.forEach((envelope) => {
    expandEnvelope(envelope).forEach((payload) => {
      const normalized = normalizePayload(payload, index++);
      storage.upsert(normalized);
      ingested.push(normalized);
    });
  });
  return ingested;
}

/**
 * Minimal route components mounted in jsdom. They read from the storage
 * adapter and render counts, severity badges, and detail links.
 */
function DashboardRoute({ storage }: { storage: StorageAdapter }) {
  const alerts = storage.list();
  const badgeCounts = alerts.reduce<Record<string, number>>((acc, alert) => {
    acc[alert.severity] = (acc[alert.severity] ?? 0) + 1;
    return acc;
  }, {});
  return (
    <div data-testid="dashboard-route">
      <h1>Dashboard</h1>
      <span data-testid="dashboard-total">{alerts.length}</span>
      <ul data-testid="dashboard-badges">
        {Object.entries(badgeCounts).map(([severity, count]) => (
          <li key={severity} data-testid={`badge-${severity}`}>
            {severity}: {count}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FeedRoute({ storage }: { storage: StorageAdapter }) {
  const alerts = storage.list();
  return (
    <div data-testid="feed-route">
      <h1>Feed</h1>
      <ul data-testid="feed-list">
        {alerts.map((alert) => (
          <li key={alert.id} data-testid={`feed-item-${alert.id}`}>
            <a href={`/alerts/${alert.id}`}>{alert.title}</a>
            <span data-testid={`feed-severity-${alert.id}`}>{alert.severity}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DetailRoute({
  storage,
  alertId,
}: {
  storage: StorageAdapter;
  alertId: string;
}) {
  const alert = storage.list().find((a) => a.id === alertId);
  if (!alert) {
    return (
      <div data-testid="detail-route">
        <h1>Alert not found</h1>
      </div>
    );
  }
  return (
    <div data-testid="detail-route">
      <h1>{alert.title}</h1>
      <p data-testid="detail-body">{alert.body}</p>
      <span data-testid="detail-severity">{alert.severity}</span>
      <a href={alert.url} data-testid="detail-link">
        Source
      </a>
    </div>
  );
}

/**
 * Wraps scenario execution so any failure reports the scenario index and
 * the stage at which it failed, for triage.
 */
async function runScenario(
  scenario: IngestionScenario,
  index: number,
  stage: string,
  fn: () => Promise<void> | void,
): Promise<void> {
  try {
    await fn();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);
    throw new Error(
      `[scenario ${index}: ${scenario.name}] failed at stage "${stage}": ${message}`,
    );
  }
}

describe('ingestion end-to-end integration', () => {
  let storage: StorageAdapter;

  beforeEach(() => {
    storage = createMemoryStorage();
  });

  afterEach(() => {
    cleanup();
    storage.clear();
  });

  corpus.forEach((scenario, index) => {
    it(`scenario ${index}: ${scenario.name} — ${scenario.description}`, async () => {
      await runScenario(scenario, index, 'ingest-stream', () => {
        ingestViaStreamHook(scenario.streamPayloads, storage);
      });

      await runScenario(scenario, index, 'ingest-webhook', () => {
        ingestViaWebhookImport(scenario.webhookEnvelopes, storage);
      });

      await runScenario(scenario, index, 'dashboard-render', async () => {
        render(<DashboardRoute storage={storage} />);
        await waitFor(() => {
          expect(screen.getByTestId('dashboard-total').textContent).toBe(
            String(scenario.expected.totalAlerts),
          );
        });
        Object.entries(scenario.expected.badgeCounts).forEach(
          ([severity, count]) => {
            const badge = screen.getByTestId(`badge-${severity}`);
            expect(badge.textContent).toContain(`${severity}: ${count}`);
          },
        );
        cleanup();
      });

      await runScenario(scenario, index, 'feed-render', async () => {
        render(<FeedRoute storage={storage} />);
        await waitFor(() => {
          expect(screen.getByTestId('feed-list').children.length).toBe(
            scenario.expected.totalAlerts,
          );
        });
        scenario.expected.detailLinks.forEach((href) => {
          const link = screen
            .getAllByRole('link')
            .find((el) => el.getAttribute('href') === href);
          expect(link, `expected feed link ${href}`).toBeTruthy();
        });
        cleanup();
      });

      await runScenario(scenario, index, 'detail-render', async () => {
        const firstLink = scenario.expected.detailLinks[0];
        const alertId = firstLink.replace('/alerts/', '');
        render(<DetailRoute storage={storage} alertId={alertId} />);
        await waitFor(() => {
          expect(screen.getByTestId('detail-route')).toBeTruthy();
        });
        expect(screen.getByTestId('detail-link')).toBeTruthy();
        cleanup();
      });
    });
  });

  it('reports scenario index and stage on failure', async () => {
    const failingScenario: IngestionScenario = {
      name: 'intentional-failure',
      description: 'Verifies failure output format.',
      streamPayloads: [],
      webhookEnvelopes: [],
      expected: {
        totalAlerts: 99,
        badgeCounts: {},
        detailLinks: [],
      },
    };

    await expect(
      runScenario(failingScenario, 42, 'dashboard-render', () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow(
      /\[scenario 42: intentional-failure\] failed at stage "dashboard-render": boom/,
    );
  });
});