import { useEffect, useMemo, useRef, useState } from 'react';

export type ShortcutScope = 'global' | (string & {});

export interface ShortcutEntry {
  id: string;
  combo: string;
  scope: ShortcutScope;
  handler: (event: KeyboardEvent) => void;
  description?: string;
}

export interface RegisteredShortcut {
  id: string;
  combo: string;
  normalizedCombo: string;
  scope: ShortcutScope;
  description?: string;
  handler: (event: KeyboardEvent) => void;
}

export interface UseKeyboardShortcutsOptions {
  activeScope?: ShortcutScope;
}

const isDev = process.env.NODE_ENV !== 'production';

const registry = new Map<string, RegisteredShortcut>();
const listeners = new Set<() => void>();
let snapshot: RegisteredShortcut[] = [];

function notify() {
  snapshot = Array.from(registry.values());
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  });
}

function registryKey(scope: ShortcutScope, id: string): string {
  return `${scope}::${id}`;
}

/**
 * Normalize a combo string into a canonical form.
 * Examples:
 *  - 'mod+n' -> 'mod+n'
 *  - 'Mod + Shift + K' -> 'mod+shift+k'
 *  - '?' -> '?'
 *  - 'Escape' -> 'escape'
 */
export function normalizeCombo(combo: string): string {
  if (!combo) return '';
  const trimmed = combo.trim();
  if (trimmed === '?') return '?';

  const parts = trimmed
    .split('+')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  const modifiers: string[] = [];
  let key = '';

  for (const part of parts) {
    switch (part) {
      case 'mod':
      case 'meta':
      case 'cmd':
      case 'command':
      case 'ctrl':
      case 'control':
        modifiers.push('mod');
        break;
      case 'shift':
        modifiers.push('shift');
        break;
      case 'alt':
      case 'option':
        modifiers.push('alt');
        break;
      default:
        key = part;
    }
  }

  const uniqueModifiers = Array.from(new Set(modifiers)).sort();
  return [...uniqueModifiers, key].filter(Boolean).join('+');
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

function eventToCombo(event: KeyboardEvent): string {
  const key = event.key;
  if (key === '?') return '?';

  const modifiers: string[] = [];
  if (event.ctrlKey || event.metaKey) modifiers.push('mod');
  if (event.shiftKey) modifiers.push('shift');
  if (event.altKey) modifiers.push('alt');

  let normalizedKey = key.toLowerCase();
  if (normalizedKey === ' ') normalizedKey = 'space';
  if (normalizedKey === 'escape' || normalizedKey === 'esc') normalizedKey = 'escape';

  const uniqueModifiers = Array.from(new Set(modifiers)).sort();
  return [...uniqueModifiers, normalizedKey].filter(Boolean).join('+');
}

function deriveScopeFromPathname(pathname: string): ShortcutScope {
  if (!pathname) return 'global';
  if (pathname.startsWith('/contracts/') && pathname !== '/contracts') {
    return 'contract-detail';
  }
  if (pathname.startsWith('/contracts')) {
    return 'contracts';
  }
  if (pathname.startsWith('/alerts')) {
    return 'alerts';
  }
  return 'global';
}

function getCurrentPathname(): string {
  if (typeof window === 'undefined') return '';
  return window.location?.pathname ?? '';
}

export function getActiveShortcuts(): RegisteredShortcut[] {
  return snapshot;
}

export function subscribeToShortcuts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useShortcutRegistry(): RegisteredShortcut[] {
  const [bindings, setBindings] = useState<RegisteredShortcut[]>(() => snapshot);

  useEffect(() => {
    setBindings(snapshot);
    return subscribeToShortcuts(() => {
      setBindings(snapshot);
    });
  }, []);

  return bindings;
}

export function useKeyboardShortcuts(
  entries: ShortcutEntry[],
  options: UseKeyboardShortcutsOptions = {},
): void {
  const { activeScope } = options;

  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const activeScopeRef = useRef<ShortcutScope>(
    activeScope ?? deriveScopeFromPathname(getCurrentPathname()),
  );
  activeScopeRef.current = activeScope ?? deriveScopeFromPathname(getCurrentPathname());

  const normalizedEntries = useMemo(
    () =>
      entries.map((entry) => ({
        ...entry,
        normalizedCombo: normalizeCombo(entry.combo),
      })),
    [entries],
  );

  const normalizedEntriesRef = useRef(normalizedEntries);
  normalizedEntriesRef.current = normalizedEntries;

  useEffect(() => {
    const registeredKeys: string[] = [];

    for (const entry of normalizedEntriesRef.current) {
      const key = registryKey(entry.scope, entry.id);
      const existing = registry.get(key);

      if (existing) {
        if (isDev) {
          console.warn(
            `[useKeyboardShortcuts] Duplicate shortcut id "${entry.id}" in scope "${entry.scope}". Replacing existing registration.`,
          );
        }
        registry.delete(key);
      }

      if (isDev && entry.normalizedCombo) {
        for (const other of registry.values()) {
          if (
            other.scope === entry.scope &&
            other.normalizedCombo === entry.normalizedCombo &&
            other.id !== entry.id
          ) {
            console.warn(
              `[useKeyboardShortcuts] Conflict detected: "${entry.id}" and "${other.id}" both use combo "${entry.normalizedCombo}" in scope "${entry.scope}".`,
            );
          }
        }
      }

      registry.set(key, {
        id: entry.id,
        combo: entry.combo,
        normalizedCombo: entry.normalizedCombo,
        scope: entry.scope,
        description: entry.description,
        handler: entry.handler,
      });
      registeredKeys.push(key);
    }

    if (registeredKeys.length > 0) {
      notify();
    }

    return () => {
      let changed = false;
      for (const key of registeredKeys) {
        if (registry.delete(key)) {
          changed = true;
        }
      }
      if (changed) {
        notify();
      }
    };
  }, [normalizedEntries]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;

      const combo = eventToCombo(event);
      const currentScope = activeScopeRef.current;
      const currentPathScope = deriveScopeFromPathname(getCurrentPathname());

      const candidates: RegisteredShortcut[] = [];
      for (const binding of registry.values()) {
        if (binding.normalizedCombo !== combo) continue;
        if (binding.scope === 'global') {
          candidates.push(binding);
        } else if (binding.scope === currentScope || binding.scope === currentPathScope) {
          candidates.push(binding);
        }
      }

      if (candidates.length === 0) return;

      // Prefer the most specific (non-global) scope.
      candidates.sort((a, b) => {
        const aSpecific = a.scope === 'global' ? 1 : 0;
        const bSpecific = b.scope === 'global' ? 1 : 0;
        return aSpecific - bSpecific;
      });

      const binding = candidates[0];
      binding.handler(event);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);
}

export default useKeyboardShortcuts;