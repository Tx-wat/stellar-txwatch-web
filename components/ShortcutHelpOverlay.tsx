'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useShortcutRegistry } from '@/hooks/useShortcutRegistry';

export interface ShortcutHelpOverlayProps {
  /** Optional label for the trigger button. */
  triggerLabel?: string;
  /** Optional className for the trigger button. */
  triggerClassName?: string;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return false;
}

function formatCombo(combo: string): string {
  return combo
    .split('+')
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return '';
      const lower = trimmed.toLowerCase();
      if (lower === 'mod' || lower === 'ctrl' || lower === 'control') return 'Ctrl';
      if (lower === 'meta' || lower === 'cmd' || lower === 'command') return '⌘';
      if (lower === 'alt' || lower === 'option') return 'Alt';
      if (lower === 'shift') return 'Shift';
      if (lower === 'escape' || lower === 'esc') return 'Esc';
      if (lower === 'space') return 'Space';
      if (trimmed.length === 1) return trimmed.toUpperCase();
      return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    })
    .filter(Boolean)
    .join(' + ');
}

export default function ShortcutHelpOverlay({
  triggerLabel = 'Keyboard shortcuts',
  triggerClassName,
}: ShortcutHelpOverlayProps) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  const { getActiveBindings } = useShortcutRegistry();

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  const toggle = useCallback(() => {
    setOpen((prev) => !prev);
  }, []);

  // Toggle on `?` key, ignoring editable targets and modifier combos.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      if (event.key !== '?') return;
      event.preventDefault();
      toggle();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggle]);

  // Close on Escape while open.
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, close]);

  // Focus management: move focus into dialog on open, restore on close.
  useEffect(() => {
    if (!open) return;

    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const dialog = dialogRef.current;
    if (dialog) {
      const focusable = dialog.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      (focusable ?? dialog).focus();
    }

    return () => {
      const previous = previouslyFocusedRef.current;
      if (previous && typeof previous.focus === 'function') {
        previous.focus();
      }
    };
  }, [open]);

  // Trap focus within the dialog while open.
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null);

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || active === dialog) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const activeBindings = getActiveBindings();

  const grouped = activeBindings.reduce<Record<string, typeof activeBindings>>(
    (acc, binding) => {
      const scope = binding.scope || 'global';
      if (!acc[scope]) acc[scope] = [];
      acc[scope].push(binding);
      return acc;
    },
    {}
  );

  const scopeOrder = Object.keys(grouped).sort((a, b) => {
    if (a === 'global') return -1;
    if (b === 'global') return 1;
    return a.localeCompare(b);
  });

  const scopeLabel = (scope: string) => {
    if (scope === 'global') return 'Global';
    return scope
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        className={triggerClassName}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={triggerLabel}
        title={triggerLabel}
      >
        ?
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl outline-none dark:bg-neutral-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 id={titleId} className="text-lg font-semibold">
                Keyboard shortcuts
              </h2>
              <button
                type="button"
                onClick={close}
                aria-label="Close keyboard shortcuts"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              >
                ✕
              </button>
            </div>

            {scopeOrder.length === 0 ? (
              <p className="text-sm text-neutral-500">No shortcuts available.</p>
            ) : (
              <div className="space-y-6">
                {scopeOrder.map((scope) => (
                  <section key={scope} aria-label={scopeLabel(scope)}>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                      {scopeLabel(scope)}
                    </h3>
                    <ul className="space-y-2">
                      {grouped[scope].map((binding) => (
                        <li
                          key={binding.id}
                          className="flex items-center justify-between gap-4 text-sm"
                        >
                          <span>{binding.description}</span>
                          <kbd className="whitespace-nowrap rounded border border-neutral-300 bg-neutral-100 px-2 py-0.5 font-mono text-xs dark:border-neutral-700 dark:bg-neutral-800">
                            {formatCombo(binding.combo)}
                          </kbd>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}

            <p className="mt-6 text-xs text-neutral-500">
              Press <kbd className="rounded border border-neutral-300 px-1 font-mono dark:border-neutral-700">?</kbd>{' '}
              to toggle this help, or <kbd className="rounded border border-neutral-300 px-1 font-mono dark:border-neutral-700">Esc</kbd>{' '}
              to close.
            </p>
          </div>
        </div>
      )}
    </>
  );
}