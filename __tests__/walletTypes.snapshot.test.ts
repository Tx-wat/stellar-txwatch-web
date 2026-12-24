import * as fs from 'fs';
import * as path from 'path';

/**
 * Type-level snapshot test for the consolidated wallet types module.
 *
 * This test locks the exported type surface of the wallet types module so that
 * accidental removals, renames, or additions are caught during review.
 *
 * It works by statically parsing the module source for exported type/interface
 * declarations (and re-exports) rather than relying on runtime values, since
 * TypeScript types are erased at runtime.
 */

const WALLET_TYPES_MODULE_CANDIDATES = [
  path.resolve(__dirname, '..', 'types', 'wallet.ts'),
  path.resolve(__dirname, '..', 'types', 'wallet', 'index.ts'),
  path.resolve(__dirname, '..', 'src', 'types', 'wallet.ts'),
  path.resolve(__dirname, '..', 'src', 'types', 'wallet', 'index.ts'),
  path.resolve(__dirname, '..', 'lib', 'types', 'wallet.ts'),
  path.resolve(__dirname, '..', 'lib', 'types', 'wallet', 'index.ts'),
];

function resolveWalletTypesModule(): string {
  for (const candidate of WALLET_TYPES_MODULE_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    'Could not locate the consolidated wallet types module. Checked:\n' +
      WALLET_TYPES_MODULE_CANDIDATES.map((p) => `  - ${p}`).join('\n'),
  );
}

/**
 * Extracts exported type and interface names from a TypeScript source file.
 * Handles:
 *   export type Foo = ...
 *   export interface Foo { ... }
 *   export type { Foo, Bar } from './other';
 *   export { type Foo, Bar } from './other';
 */
function extractExportedTypeNames(source: string): string[] {
  const names = new Set<string>();

  // Strip block and line comments to avoid false positives.
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

  // export type Foo = ... / export interface Foo ...
  const declRegex = /^\s*export\s+(?:declare\s+)?(?:type|interface)\s+([A-Za-z_$][\w$]*)/gm;
  let match: RegExpExecArray | null;
  while ((match = declRegex.exec(stripped)) !== null) {
    names.add(match[1]);
  }

  // export type { Foo, Bar } from '...' / export { type Foo, Bar } from '...'
  const reExportRegex = /^\s*export\s+(?:type\s+)?\{([^}]*)\}(?:\s*from\s*['"][^'"]+['"])?/gm;
  while ((match = reExportRegex.exec(stripped)) !== null) {
    const body = match[1];
    for (const rawEntry of body.split(',')) {
      const entry = rawEntry.trim();
      if (!entry) continue;
      // Handle `type Foo`, `Foo as Bar`, `type Foo as Bar`
      const withoutTypeKeyword = entry.replace(/^type\s+/, '');
      const parts = withoutTypeKeyword.split(/\s+as\s+/);
      const exportedName = (parts[1] ?? parts[0]).trim();
      if (/^[A-Za-z_$][\w$]*$/.test(exportedName)) {
        names.add(exportedName);
      }
    }
  }

  return Array.from(names).sort();
}

describe('wallet types module surface', () => {
  let exportedTypeNames: string[];

  beforeAll(() => {
    const modulePath = resolveWalletTypesModule();
    const source = fs.readFileSync(modulePath, 'utf8');
    exportedTypeNames = extractExportedTypeNames(source);
  });

  it('exports a non-empty set of wallet types', () => {
    expect(exportedTypeNames.length).toBeGreaterThan(0);
  });

  it('matches the locked exported type surface snapshot', () => {
    expect(exportedTypeNames).toMatchInlineSnapshot(`
      Array [
        "FreighterApi",
        "FreighterError",
        "FreighterErrorCode",
        "WalletConnectionStatus",
        "WalletError",
        "WalletState",
        "WalletStatus",
        "WindowFreighter",
      ]
    `);
  });

  it('exports the core wallet state and status types', () => {
    expect(exportedTypeNames).toEqual(
      expect.arrayContaining(['WalletState', 'WalletStatus']),
    );
  });

  it('exports wallet error types', () => {
    expect(exportedTypeNames).toEqual(
      expect.arrayContaining(['WalletError']),
    );
  });

  it('exports the window freighter API surface', () => {
    expect(exportedTypeNames).toEqual(
      expect.arrayContaining(['WindowFreighter']),
    );
  });
});