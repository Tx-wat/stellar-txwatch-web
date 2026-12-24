import {
  safeParseStorage,
  onStorageError,
  clearStorageErrorHandlers,
  StorageErrorContext,
} from '../storageLogger';
import { vi } from 'vitest';

const captureExceptionMock = vi.fn();
const addBreadcrumbMock = vi.fn();

vi.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => captureExceptionMock(...args),
  addBreadcrumb: (...args: unknown[]) => addBreadcrumbMock(...args),
}));

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem:   (key: string) => store[key] ?? null,
    setItem:   (key: string, value: string) => { store[key] = value; },
    removeItem:(key: string) => { delete store[key]; },
    clear:     () => { store = {}; },
  };
})();
Object.defineProperty(global, 'localStorage', { value: localStorageMock });

beforeEach(() => {
  localStorageMock.clear();
  clearStorageErrorHandlers();
  captureExceptionMock.mockClear();
  addBreadcrumbMock.mockClear();
  delete process.env.NEXT_PUBLIC_SENTRY_DSN;
});

describe('safeParseStorage', () => {
  it('returns parsed value for valid JSON', () => {
    localStorage.setItem('key1', JSON.stringify([{ id: 'x' }]));
    expect(safeParseStorage('key1', [])).toEqual([{ id: 'x' }]);
  });

  it('returns fallback for missing key', () => {
    expect(safeParseStorage('missing', [])).toEqual([]);
  });

  it('returns fallback for malformed JSON', () => {
    localStorage.setItem('bad', '{not valid json}');
    expect(safeParseStorage('bad', [])).toEqual([]);
  });

  it('fires onStorageError hook for malformed JSON', () => {
    const received: StorageErrorContext[] = [];
    onStorageError(ctx => received.push(ctx));
    localStorage.setItem('bad2', 'definitely not json');
    safeParseStorage('bad2', null);
    expect(received).toHaveLength(1);
    expect(received[0].key).toBe('bad2');
    expect(received[0].rawValue).toBe('definitely not json');
    expect(received[0].timestamp).toBeTruthy();
  });

  it('does not fire hook for a missing key', () => {
    const received: StorageErrorContext[] = [];
    onStorageError(ctx => received.push(ctx));
    safeParseStorage('not-set', []);
    expect(received).toHaveLength(0);
  });

  it('does not throw if an error handler itself throws', () => {
    onStorageError(() => { throw new Error('handler crash'); });
    localStorage.setItem('bad3', 'bad');
    expect(() => safeParseStorage('bad3', null)).not.toThrow();
  });
});

describe('safeParseStorage Sentry forwarding', () => {
  it('forwards parse errors to Sentry when DSN is set', () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = 'https://example.ingest.sentry.io/1';
    localStorage.setItem('sentry-bad', '{not valid json}');
    safeParseStorage('sentry-bad', null);
    expect(captureExceptionMock).toHaveBeenCalledTimes(1);
    const [error, context] = captureExceptionMock.mock.calls[0];
    expect(error).toBeInstanceOf(Error);
    expect((context as { extra?: { key?: string } }).extra?.key).toBe('sentry-bad');
  });

  it('truncates the raw value forwarded to Sentry', () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = 'https://example.ingest.sentry.io/1';
    const longValue = 'x'.repeat(5000);
    localStorage.setItem('sentry-long', longValue);
    safeParseStorage('sentry-long', null);
    expect(captureExceptionMock).toHaveBeenCalledTimes(1);
    const [, context] = captureExceptionMock.mock.calls[0];
    const rawValue = (context as { extra?: { rawValue?: string } }).extra?.rawValue;
    expect(typeof rawValue).toBe('string');
    expect((rawValue as string).length).toBeLessThan(longValue.length);
  });

  it('does not call Sentry when DSN is not set', () => {
    localStorage.setItem('sentry-off', 'not json');
    safeParseStorage('sentry-off', null);
    expect(captureExceptionMock).not.toHaveBeenCalled();
  });
});

describe('storage error breadcrumbs', () => {
  it('adds a breadcrumb for storage parse errors when Sentry is enabled', () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = 'https://example.ingest.sentry.io/1';
    localStorage.setItem('crumb-bad', '{not valid json}');
    safeParseStorage('crumb-bad', null);

    expect(addBreadcrumbMock).toHaveBeenCalledTimes(1);
    const [breadcrumb] = addBreadcrumbMock.mock.calls[0] as [Record<string, unknown>];
    expect(breadcrumb.category).toBe('storage.error');
    expect(breadcrumb.level).toBe('warning');
    expect(breadcrumb.message).toContain('crumb-bad');
    expect((breadcrumb.data as Record<string, unknown>).key).toBe('crumb-bad');
  });

  it('truncates rawValue in breadcrumbs on injected failures', () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = 'https://example.ingest.sentry.io/1';
    const longValue = 'y'.repeat(5000);
    localStorage.setItem('crumb-long', longValue);
    safeParseStorage('crumb-long', null);

    const [breadcrumb] = addBreadcrumbMock.mock.calls[0] as [Record<string, unknown>];
    const rawValue = (breadcrumb.data as Record<string, unknown>).rawValue as string;
    expect(rawValue.length).toBeLessThan(longValue.length);
    expect(rawValue.length).toBeLessThanOrEqual(200);
  });

  it('does not add breadcrumbs when Sentry is disabled', () => {
    localStorage.setItem('crumb-off', 'not json');
    safeParseStorage('crumb-off', null);
    expect(addBreadcrumbMock).not.toHaveBeenCalled();
  });
});
