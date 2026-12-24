# Testing

Guide for running and writing tests in `stellar-txwatch-web`.

The project uses [Vitest](https://vitest.dev/) for unit, component and accessibility tests, and
[Playwright](https://playwright.dev/) for end-to-end tests.

## Requirements

- Node.js 18+ (CI uses Node 20)
- A one-time `npm install` in the repo root

```bash
npm install
```

For end-to-end tests, install the Playwright browsers once:

```bash
npx playwright install chromium
```

## Running tests

| Command | What it does |
|---|---|
| `npm test` | Runs the whole Vitest suite once and exits (`vitest --run`). This is what CI runs. |
| `npm run test:watch` | Watch mode, re-runs affected files on change (`vitest`) |
| `npm run test:e2e` | Runs the Playwright suite (starts `npm run dev` on port 3000 if needed) |

### Scoped runs

Use these while iterating. Each one only runs the tests you name.

| Goal | Command |
|---|---|
| One Vitest file | `npx vitest run lib/__tests__/storage.test.ts` |
| One folder of Vitest files | `npx vitest run lib/__tests__` or `npx vitest run __tests__/accessibility` |
| Tests whose name matches | `npx vitest run -t "deleteContract"` |
| Matching file name fragment | `npx vitest run contractSort` |
| One Playwright spec | `npx playwright test e2e/smoke.spec.ts` |
| Playwright tests matching a title | `npx playwright test --grep "deletion workflow"` |
| Coverage report | `npx vitest run --coverage` (requires `npm i -D @vitest/coverage-v8`) |

`npm test` is the command CI should use. It never watches.

## Suite inventory

| Category | Location | Environment | Scoped command |
|---|---|---|---|
| Unit tests for `lib/` | `lib/__tests__/*.test.ts` | node/jsdom (default jsdom) | `npx vitest run lib/__tests__` |
| Component tests | `__tests__/*.test.tsx`, `__tests__/*.test.ts` | jsdom | `npx vitest run __tests__` |
| Accessibility route and component sweeps (axe) | `__tests__/accessibility/*.test.tsx` | jsdom | `npx vitest run __tests__/accessibility` |
| End-to-end (Playwright) | `e2e/*.spec.ts` | real browser | `npx playwright test e2e/<file>` |

Current E2E specs:

| Spec | Covers | Scoped command |
|---|---|---|
| `e2e/smoke.spec.ts` | Home page loads | `npx playwright test e2e/smoke.spec.ts` |
| `e2e/add-contract.spec.ts` | Add-contract form, happy path and validation errors | `npx playwright test e2e/add-contract.spec.ts` |
| `e2e/delete-contract.spec.ts` | Delete confirmation modal and cleanup | `npx playwright test e2e/delete-contract.spec.ts` |

Notes on what is **not** in the default run:

- `lib/__tests__/lastAlertTimes.bench.ts` is a benchmark file, not a test file. `npm test` does not run it.
- There is no ingestion test suite yet. New suites for ingestion or route sweeps should be added with
  the conventions below and listed in this table.

## Test configuration

Vitest is configured in `vitest.config.ts`:

- `environment: 'jsdom'`: a DOM is available by default, so `window` and `localStorage` exist.
- `globals: true`: `describe`, `it` and `expect` are global, but explicit imports are still preferred.
- `setupFiles: ['./vitest.setup.ts']`: loads `@testing-library/jest-dom` matchers.
- `exclude`: `e2e/**`, `node_modules/**`, `dist/**`, `.next/**`. Playwright specs never run under Vitest.
- `@/` resolves to the repo root, so imports look like `@/lib/api`.

Playwright is configured in `playwright.config.ts`: tests live in `./e2e`, the base URL is
`http://localhost:3000`, and the dev server is started with `npm run dev`.

## Where to add new tests

Tests are **never** co-located next to the source file. They always live in a `__tests__/` directory:
`lib/__tests__/` for the code in `lib/`, and the repo-root `__tests__/` for components and pages.
Accessibility tests go in `__tests__/accessibility/`. E2E specs go in `e2e/`.

| Code under test | Test location | File naming |
|---|---|---|
| `lib/storage.ts` | `lib/__tests__/` | `lib/__tests__/storage.test.ts` |
| `lib/format.ts` | `lib/__tests__/` | `lib/__tests__/format.test.ts` |
| `components/ContractCard.tsx` | `__tests__/` (repo root) | `__tests__/ContractCard.test.tsx` |
| `app/contracts/page.tsx` | `__tests__/` (repo root) | `__tests__/ContractsPage.test.ts` |

Rules of thumb:

- Name the file after the module or component it covers: `<module>.test.ts` for plain TypeScript,
  `<Component>.test.tsx` for React components.
- Import the module under test with a relative path when the test sits in the same folder
  (`import { saveContract } from '../storage'`), and with the `@/` alias otherwise
  (`import { apiFetch } from '@/lib/api'`).
- Prefer explicit imports from `vitest` (`import { describe, it, expect } from 'vitest'`).
- One behaviour per `it()`. Name the test after the behaviour, not the function
  (`it('returns empty array when no contracts are saved')`).

## Fixtures

Inline fixtures are the default. The convention in use is:

- Declare fixtures inline at the top of the test file, with a descriptive name ending in `Fixture`
  (for example `contractsFixture` and `alertsFixture` in `__tests__/CompareContractsPage.test.tsx`).
- Keep each fixture typed with the real type from `types/index.ts`, so drift from the Rust core shows
  up as a type error.
- Build per-test variations with a spread (`{ ...contractsFixture[0], label: 'Other' }`), not by
  mutating shared objects.

If a fixture is needed by more than one file, move it to a shared module and update this section in the
same PR.

### Seeding storage and pinning the clock

Shared helpers live in `__tests__/support/seedStorage.ts`:

- `seedStorage({ CONTRACTS: [...], ALERTS: [...] })` writes JSON under keys from `lib/storageKeys.ts`.
  Do not write raw key strings in tests.
- `resetStorage()` clears every app-owned key from `localStorage` and `sessionStorage`.
- `useStorageReset()` runs `resetStorage()` before and after each test in a `describe` block.
- `useFixedClock()` pins `Date` to `FIXED_NOW_MS` (2026-01-15 12:00 UTC) for the block. Use it for
  suites that count "today" alerts, prune by retention, or show relative times.

```ts
import { describe, it, expect } from 'vitest'
import { seedStorage, useStorageReset, useFixedClock, FIXED_NOW_MS } from '@/__tests__/support/seedStorage'

describe('today alert count', () => {
  useStorageReset()
  useFixedClock()

  it('counts alerts from the fixed day only', () => {
    seedStorage({ ALERTS: [{ timestamp: FIXED_NOW_MS - 60_000 /* ... */ }] })
    // assertions here
  })
})
```

CI runs the whole suite twice, once with `TZ=UTC` and once with `TZ=Pacific/Kiritimati`
(see `.github/workflows/test.yml`). A test that passes in one zone and fails in the other is
date-dependent and should use `useFixedClock()`.

## Unit tests

Unit tests cover the pure logic in `lib/`:

```ts
import { describe, it, expect } from 'vitest'
import { formatAmount } from '@/lib/formatAmount'

describe('formatAmount', () => {
  it('formats an amount with the asset decimals', () => {
    expect(formatAmount('150.5', 'USDC')).toBe('150.50 USDC')
  })
})
```

## Mocking localStorage

`lib/storage.ts` reads and writes `localStorage`. Some `lib/` tests run where it is not provided, so
they install a mock before importing the module under test.

The mock **must** expose `length` and `key(i)`: `lib/storage.ts` uses them to measure the used quota
(`getStorageSize()`), and without them the quota checks silently do nothing.

```ts
import { describe, it, expect, beforeEach } from 'vitest'

// Minimal localStorage mock
const store: Record<string, string> = {}
const localStorageMock = {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, value: string) => { store[key] = value },
  removeItem: (key: string) => { delete store[key] },
  clear: () => { Object.keys(store).forEach((k) => delete store[k]) },
  get length() { return Object.keys(store).length },
  key: (i: number) => Object.keys(store)[i] ?? null,
}
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true })

beforeEach(() => localStorageMock.clear())
```

The same pattern is used in `lib/__tests__/storage.test.ts` and `lib/__tests__/dashboard.test.ts`.

## Mocking `window.freighter`

Freighter is a browser extension, so `window.freighter` only exists when the extension is installed.
Wallet-gated code must therefore be tested with a stubbed extension object:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const PUBLIC_KEY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

beforeEach(() => {
  ;(window as unknown as { freighter: unknown }).freighter = {
    isConnected: vi.fn().mockResolvedValue(true),
    getPublicKey: vi.fn().mockResolvedValue(PUBLIC_KEY),
    getNetwork: vi.fn().mockResolvedValue('TESTNET'),
    signTransaction: vi.fn().mockResolvedValue('AAAA...signed-xdr'),
  }
})

afterEach(() => {
  delete (window as unknown as { freighter?: unknown }).freighter
})
```

To simulate a user rejecting the request, make the promise reject:

```ts
getPublicKey: vi.fn().mockRejectedValue(new Error('User rejected'))
```

> **Note**
> Vitest exposes the mock API as `vi.*`. `setupFiles` also aliases the legacy `jest` global to `vi` for
> older suites, but new tests should use `vi.fn()`, `vi.clearAllMocks()` and `vi.spyOn()`.

## Component tests

Component tests live in the root `__tests__/` folder and use `@testing-library/react`. They run under
jsdom by default, so no pragma is needed. A `// @vitest-environment jsdom` pragma is still harmless and
is used in the accessibility suites for clarity.

```tsx
import { render, screen } from '@testing-library/react'
import ContractCard from '@/components/ContractCard'

describe('ContractCard', () => {
  it('renders the contract label', () => {
    render(<ContractCard contract={mockContract} />)
    expect(screen.getByText('My Contract')).toBeInTheDocument()
  })
})
```

## Accessibility tests

Accessibility suites in `__tests__/accessibility/` use `vitest-axe` to run axe against rendered output.
Add a new route or component to that folder when its markup changes in a way that could affect
keyboard, label or contrast behaviour.

## E2E tests (Playwright)

E2E specs live in `e2e/` and run against the dev server:

```
e2e/
  smoke.spec.ts               # Home page loads
  add-contract.spec.ts        # Add-contract form
  delete-contract.spec.ts     # Delete confirmation modal
playwright.config.ts          # browser + webServer config
```

The Freighter extension is not available in a test browser, so the wallet must be stubbed before the
page loads, with `page.addInitScript`:

```ts
await page.addInitScript(() => {
  ;(window as unknown as { freighter: unknown }).freighter = {
    isConnected: async () => true,
    getPublicKey: async () => 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    getNetwork: async () => 'TESTNET',
    signTransaction: async (xdr: string) => xdr,
  }
})
```

`addInitScript` runs before any page script, so the stub is already in place when the app boots.

## Network calls in tests

Tests must never hit the real network. Stub `fetch` instead:

```ts
import { vi } from 'vitest'

global.fetch = vi.fn().mockResolvedValue({
  ok: true,
  json: () => Promise.resolve({}),
})
```

## Failure diagnostics for storage-driven tests

Storage-driven suites (ingestion, identity assignment, migration, list state) fail with opaque
assertion mismatches: the expected and actual values differ, but the log does not say *which*
seeded key or entry diverged. The shared helper in `lib/__tests__/helpers/storageDump.ts` fixes
that by dumping a bounded summary of the seeded keys **only when an assertion fails**.

### Usage

Register the keys you seed, then wrap the assertion in `withStorageDump`. The helper runs the
assertion and, if it throws, prints the dump before re-throwing the original error:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { withStorageDump } from './helpers/storageDump'

describe('ingestion', () => {
  beforeEach(() => {
    localStorageMock.clear()
    // seed the keys this test depends on
    localStorage.setItem('txwatch:contracts', JSON.stringify(contracts))
    localStorage.setItem('txwatch:events', JSON.stringify(events))
  })

  it('assigns identities to ingested events', async () => {
    await withStorageDump(
      ['txwatch:contracts', 'txwatch:events'],
      async () => {
        await ingestEvents(events)
        expect(readIdentities()).toEqual(expectedIdentities)
      },
    )
  })
})
```

`withStorageDump(keys, fn)` accepts either a sync or an async callback and returns whatever `fn`
returns, so it can wrap a single `expect(...)` or a whole arrange/act/assert block.

### What the dump contains

For each listed key the helper emits one block:

- the key name and whether it is present (missing keys are reported, not skipped);
- the raw byte length and the parsed shape (`array` / `object` / scalar);
- for arrays: the item count and the first few entry ids;
- for objects: the top-level key count and the first few keys;
- the **first divergent entry ids** — the ids present in the stored value but not in the expected
  value (or vice versa) when an `expected` value is passed as the optional third argument:

```ts
await withStorageDump(['txwatch:events'], () => {
  expect(readEvents()).toEqual(expectedEvents)
}, expectedEvents)
```

### Bounding

Dumps are deliberately small so they do not bloat CI logs:

- at most `MAX_DUMP_KEYS` keys (default 8) are dumped per failure;
- each key's raw value is truncated to `MAX_VALUE_CHARS` characters (default 500);
- array/object previews list at most `MAX_PREVIEW_ITEMS` entries (default 5);
- divergent id lists are capped at `MAX_DIVERGENT_IDS` (default 10) and end with `… (+N more)`.

### No output on passing runs

The helper only writes to the console from its `catch` path, so a passing test emits **nothing**.
This is asserted by the meta-test in `lib/__tests__/storageDump.test.ts`, which spies on
`console.error` / `console.log` and checks that a passing `withStorageDump` call produces zero
calls. Do not add unconditional logging to the helper or to shared fixtures — if you need to
inspect state while developing, use `withStorageDump` and let the assertion fail.

### Wiring into a new suite

1. Seed the keys your test reads in `beforeEach` (see [Mocking localStorage](#mocking-localstorage)).
2. Pass the list of seeded keys to `withStorageDump` around the assertion that can fail.
3. Pass the expected value as the optional third argument when you want divergent entry ids.
4. Keep the key list to the keys the test actually depends on — unrelated keys add noise.

## CI

`.github/workflows/test.yml` runs `npm test` on every push and pull request. `.github/workflows/ci.yml`
runs lint, type-check and build, plus a bundle-size check on pull requests.

## Type-checking tests

`tsconfig.json` excludes `**/__tests__/**`, `*.test.ts` and `*.test.tsx`, so `npx tsc --noEmit` does
**not** type-check test files. Vitest strips types when it runs and does not report type errors, so only
your editor flags them. There is no separate test type-check script yet.

## Before opening a pull request

```bash
npm test          # the whole Vitest suite must pass
npx tsc --noEmit  # type-check the application code
npm run lint      # zero lint errors
```

If your change touches a user flow covered by `e2e/`, also run the matching spec with
`npx playwright test <file>`.

## Rule catalogue snapshot matrix

`__tests__/AlertRuleBadgeCatalogue.test.tsx` covers every entry in `AlertRuleTypeSchema` in two parameter
states (null and populated `asset`/`name`). It asserts explicit labels, colour classes and tooltip text
instead of generated snapshot files, and it fails when a catalogue addition has no badge entry.

It also asserts the unknown-type fallback (raw type string, neutral styling, "Unrecognised alert rule type").

When a catalogue entry changes intentionally:

1. Update the matching row in `CATALOGUE` in `__tests__/AlertRuleBadgeCatalogue.test.tsx`.
2. Update the matching `formatRuleSummary` assertions in `lib/__tests__/format.test.ts` if the summary text changes.
3. Run `npx vitest run __tests__/AlertRuleBadgeCatalogue.test.tsx lib/__tests__/format.test.ts`, then `npm test`.
4. Describe the label or colour change in the pull request so reviewers can check it against the design.
