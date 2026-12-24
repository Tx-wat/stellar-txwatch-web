import React from 'react';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
  KeyboardShortcutProvider,
  useKeyboardShortcuts,
  useShortcutScope,
  type ShortcutDefinition,
} from '@/hooks/useKeyboardShortcuts';
import { ShortcutHelpOverlay } from '@/components/ShortcutHelpOverlay';
import { NewContractShortcut } from '@/components/NewContractShortcut';
import { ThemeToggle } from '@/components/ThemeToggle';

/**
 * Helper: registers a list of shortcuts from within a component.
 */
function ShortcutRegistrar({ shortcuts }: { shortcuts: ShortcutDefinition[] }) {
  useKeyboardShortcuts(shortcuts);
  return null;
}

/**
 * Helper: activates a route scope for its children.
 */
function ScopeActivator({
  scope,
  children,
}: {
  scope: string;
  children?: React.ReactNode;
}) {
  useShortcutScope(scope);
  return <>{children}</>;
}

function pressKey(key: string, options: KeyboardEventInit = {}) {
  act(() => {
    fireEvent.keyDown(window, { key, ...options });
  });
}

describe('useKeyboardShortcuts registry', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('fires global shortcuts regardless of active route scope', () => {
    const handler = vi.fn();

    render(
      <KeyboardShortcutProvider>
        <ShortcutRegistrar
          shortcuts={[
            { id: 'global-search', combo: '/', scope: 'global', handler },
          ]}
        />
        <ScopeActivator scope="contracts" />
      </KeyboardShortcutProvider>,
    );

    pressKey('/');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('fires route-scoped shortcuts only when their scope is active', () => {
    const handler = vi.fn();

    render(
      <KeyboardShortcutProvider>
        <ShortcutRegistrar
          shortcuts={[
            { id: 'contracts-new', combo: 'n', scope: 'contracts', handler },
          ]}
        />
        <ScopeActivator scope="alerts" />
      </KeyboardShortcutProvider>,
    );

    // Inactive scope: should not fire.
    pressKey('n');
    expect(handler).not.toHaveBeenCalled();

    // Activate the matching scope: should fire.
    cleanup();
    render(
      <KeyboardShortcutProvider>
        <ShortcutRegistrar
          shortcuts={[
            { id: 'contracts-new', combo: 'n', scope: 'contracts', handler },
          ]}
        />
        <ScopeActivator scope="contracts" />
      </KeyboardShortcutProvider>,
    );

    pressKey('n');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('does not fire a route-scoped shortcut when no scope is active', () => {
    const handler = vi.fn();

    render(
      <KeyboardShortcutProvider>
        <ShortcutRegistrar
          shortcuts={[
            { id: 'alerts-jump', combo: 'a', scope: 'alerts', handler },
          ]}
        />
      </KeyboardShortcutProvider>,
    );

    pressKey('a');
    expect(handler).not.toHaveBeenCalled();
  });

  it('ignores shortcuts when focus is inside an editable element', () => {
    const handler = vi.fn();

    render(
      <KeyboardShortcutProvider>
        <ShortcutRegistrar
          shortcuts={[
            { id: 'global-search', combo: '/', scope: 'global', handler },
          ]}
        />
        <input aria-label="search" />
      </KeyboardShortcutProvider>,
    );

    const input = screen.getByLabelText('search');
    input.focus();
    act(() => {
      fireEvent.keyDown(input, { key: '/' });
    });

    expect(handler).not.toHaveBeenCalled();
  });

  it('logs a dev-mode warning when two shortcuts conflict in the same scope', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      render(
        <KeyboardShortcutProvider>
          <ShortcutRegistrar
            shortcuts={[
              { id: 'first', combo: 'k', scope: 'global', handler: vi.fn() },
              { id: 'second', combo: 'k', scope: 'global', handler: vi.fn() },
            ]}
          />
        </KeyboardShortcutProvider>,
      );

      expect(warnSpy).toHaveBeenCalled();
      const messages = warnSpy.mock.calls.map((args) =>
        args.map((a) => String(a)).join(' '),
      );
      expect(
        messages.some((m) => /conflict/i.test(m) && /k/i.test(m)),
      ).toBe(true);
    } finally {
      process.env.NODE_ENV = originalEnv;
      warnSpy.mockRestore();
    }
  });

  it('does not warn about conflicts in production mode', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      render(
        <KeyboardShortcutProvider>
          <ShortcutRegistrar
            shortcuts={[
              { id: 'first', combo: 'k', scope: 'global', handler: vi.fn() },
              { id: 'second', combo: 'k', scope: 'global', handler: vi.fn() },
            ]}
          />
        </KeyboardShortcutProvider>,
      );

      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = originalEnv;
      warnSpy.mockRestore();
    }
  });

  it('allows the same combo in different scopes without warning', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      render(
        <KeyboardShortcutProvider>
          <ShortcutRegistrar
            shortcuts={[
              { id: 'global-k', combo: 'k', scope: 'global', handler: vi.fn() },
              { id: 'contracts-k', combo: 'k', scope: 'contracts', handler: vi.fn() },
            ]}
          />
        </KeyboardShortcutProvider>,
      );

      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = originalEnv;
      warnSpy.mockRestore();
    }
  });
});

describe('ShortcutHelpOverlay', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('opens on "?" and lists active bindings grouped by scope', () => {
    render(
      <KeyboardShortcutProvider>
        <ShortcutRegistrar
          shortcuts={[
            {
              id: 'global-search',
              combo: '/',
              scope: 'global',
              label: 'Focus search',
              handler: vi.fn(),
            },
            {
              id: 'contracts-new',
              combo: 'n',
              scope: 'contracts',
              label: 'New contract',
              handler: vi.fn(),
            },
          ]}
        />
        <ScopeActivator scope="contracts" />
        <ShortcutHelpOverlay />
      </KeyboardShortcutProvider>,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    pressKey('?');

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();

    // Grouped by scope headings.
    expect(screen.getByText(/global/i)).toBeInTheDocument();
    expect(screen.getByText(/contracts/i)).toBeInTheDocument();

    // Bindings listed.
    expect(screen.getByText(/focus search/i)).toBeInTheDocument();
    expect(screen.getByText(/new contract/i)).toBeInTheDocument();
  });

  it('only lists bindings for the active scope plus global', () => {
    render(
      <KeyboardShortcutProvider>
        <ShortcutRegistrar
          shortcuts={[
            {
              id: 'global-search',
              combo: '/',
              scope: 'global',
              label: 'Focus search',
              handler: vi.fn(),
            },
            {
              id: 'alerts-jump',
              combo: 'a',
              scope: 'alerts',
              label: 'Jump to alerts',
              handler: vi.fn(),
            },
          ]}
        />
        <ScopeActivator scope="contracts" />
        <ShortcutHelpOverlay />
      </KeyboardShortcutProvider>,
    );

    pressKey('?');

    expect(screen.getByText(/focus search/i)).toBeInTheDocument();
    expect(screen.queryByText(/jump to alerts/i)).not.toBeInTheDocument();
  });

  it('closes on Escape', () => {
    render(
      <KeyboardShortcutProvider>
        <ShortcutRegistrar
          shortcuts={[
            {
              id: 'global-search',
              combo: '/',
              scope: 'global',
              label: 'Focus search',
              handler: vi.fn(),
            },
          ]}
        />
        <ShortcutHelpOverlay />
      </KeyboardShortcutProvider>,
    );

    pressKey('?');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    pressKey('Escape');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('migrated shortcut bindings', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('NewContractShortcut opens the add-contract form via the registry', () => {
    const onOpen = vi.fn();

    render(
      <KeyboardShortcutProvider>
        <NewContractShortcut onOpen={onOpen} />
      </KeyboardShortcutProvider>,
    );

    pressKey('n');
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('NewContractShortcut respects its route scope', () => {
    const onOpen = vi.fn();

    render(
      <KeyboardShortcutProvider>
        <NewContractShortcut onOpen={onOpen} scope="contracts" />
        <ScopeActivator scope="alerts" />
      </KeyboardShortcutProvider>,
    );

    pressKey('n');
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('ThemeToggle toggles theme via the registry binding', () => {
    const onToggle = vi.fn();

    render(
      <KeyboardShortcutProvider>
        <ThemeToggle onToggle={onToggle} />
      </KeyboardShortcutProvider>,
    );

    pressKey('t');
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});