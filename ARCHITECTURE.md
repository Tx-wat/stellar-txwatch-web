# File Ownership & Area Map

This document maps key files and directories to their functional areas, helping contributors understand which files to modify for specific features.

> **Keep this file current.** When adding/removing/renaming routes, hooks, components, or `lib/` modules, update the matching table in the same PR (see `CONTRIBUTING.md` docs checklist).

## Directory Structure & Ownership

### `/app` — Pages & Routing

| File/Directory | Responsibility |
|---|---|
| `app/page.tsx` | Landing page — hero, feature overview, CTA |
| `app/layout.tsx` | Root layout — navigation, providers, global shell |
| `app/globals.css` | Global styles and Tailwind layer defaults |
| `app/error.tsx` | Route-level error boundary UI |
| `app/global-error.tsx` | Root/global error boundary UI |
| `app/not-found.tsx` | 404 page |
| `app/dashboard/page.tsx` | Dashboard — contract stats and overview |
| `app/alerts/page.tsx` | Alerts feed/history view across watched contracts |
| `app/contracts/page.tsx` | Contract list — search, filter, sort, pagination, bulk actions |
| `app/contracts/new/page.tsx` | Add-contract form — validation, registration, webhook test |
| `app/contracts/[id]/page.tsx` | Contract detail — rules, webhook history, settings/actions |
| `app/contracts/compare/page.tsx` | Compare two watched contracts side by side |
| `app/settings/page.tsx` | App settings (API key, explorer preference, connection test) |

### `/components` — Reusable UI Components

| File | Responsibility |
|---|---|
| `ActiveRulesList.tsx` | Renders active alert rules for a contract |
| `AlertHeatmap.tsx` | 30-day alert frequency heatmap visualization |
| `AlertRuleBadge.tsx` | Rule type badge/label/description display |
| `ApiModeBadge.tsx` | Indicates local/mock vs API-backed mode |
| `BulkActionBar.tsx` | Bulk selection actions for contract list |
| `BulkDeleteModal.tsx` | Confirmation modal for bulk contract deletion |
| `ClearHistoryModal.tsx` | Confirmation modal for clearing alert history |
| `ContractCard.tsx` | Contract summary card (label, network, status) |
| `ContractExpiryBanner.tsx` | Warning/banner for contract expiry/TTL state |
| `ContractHeader.tsx` | Contract detail header (identity/actions/summary) |
| `ContractListToolbar.tsx` | Contract list search, filters, sort and view controls |
| `ContractMetadataCards.tsx` | Contract metadata summary cards |
| `ContractQrModal.tsx` | QR code modal for sharing/viewing contract info |
| `CopyButton.tsx` | Copy-to-clipboard utility button |
| `CopyRulesModal.tsx` | Modal for copying rules between contracts |
| `DeleteContractModal.tsx` | Confirmation modal for single contract deletion |
| `EditDetailsModal.tsx` | Modal for editing contract details/metadata |
| `EditRulesModal.tsx` | Modal for editing contract alert rules |
| `EmptyState.tsx` | Empty-state placeholder for lists/views |
| `FreighterConnect.tsx` | Freighter wallet connect/disconnect UI |
| `HeaderSyncStatus.tsx` | Header sync/connection status indicator |
| `MetadataSection.tsx` | Contract metadata section layout |
| `MobileNav.tsx` | Mobile navigation drawer/menu |
| `NetworkBadge.tsx` | Network indicator badge (mainnet/testnet/futurenet) |
| `NetworkEditField.tsx` | Network selection/edit field |
| `NetworkPie.tsx` | Network distribution chart/pie visualization |
| `NewContractShortcut.tsx` | Shortcut/action to create a new watched contract |
| `OnboardingTour.tsx` | First-run onboarding tour UI |
| `RuleBuilder.tsx` | Alert rule builder/editor form |
| `SortToggle.tsx` | Sort direction/toggle control |
| `SyncIndicator.tsx` | Sync state indicator |
| `ThemeProvider.tsx` | Theme context/provider setup |
| `ThemeToggle.tsx` | Light/dark theme toggle control |
| `TimezoneProvider.tsx` | Timezone context/provider for timestamp display |
| `Toast.tsx` | Toast notification presentation |
| `ToastProvider.tsx` | Toast notification state/provider |
| `WalletStatusBadge.tsx` | Wallet connected/disconnected status badge |
| `WebVitals.tsx` | Web vitals reporting hook-in/component |
| `WebhookLog.tsx` | Webhook delivery history table/log |
| `WebhookLogCard.tsx` | Compact webhook log entry/card view |
| `skeletons/ActiveRulesListSkeleton.tsx` | Loading skeleton for active rules list |
| `skeletons/ContractHeaderSkeleton.tsx` | Loading skeleton for contract header |
| `skeletons/WebhookLogSkeleton.tsx` | Loading skeleton for webhook log |
| `ui/Button.tsx` | Shared button primitive (variants/sizes/loading) |

### `/lib` — Business Logic & Utilities

| File | Responsibility |
|---|---|
| `api.ts` | Backend API fetch wrapper and API-mode calls |
| `constants.ts` | Shared app constants (limits, defaults, timing) |
| `contractCsv.ts` | Contract CSV import/export helpers |
| `contractExpiry.ts` | Contract TTL/expiry calculations and helpers |
| `contractSort.ts` | Contract list sorting/comparator helpers |
| `env.ts` | Environment variable access/normalization |
| `explorer.ts` | Explorer URL/identifier helpers |
| `exportStorage.ts` | Local storage export/import snapshot helpers |
| `format.ts` | General display formatting utilities |
| `formatAmount.ts` | Amount/asset formatting helpers |
| `inMemoryStorageAdapter.ts` | In-memory storage adapter (tests/non-browser) |
| `ruleTemplates.ts` | Built-in alert rule templates |
| `schemas.ts` | Zod schemas (canonical runtime validation/source for inferred types) |
| `stellar.ts` | Stellar/Soroban network helpers, validation, explorer links |
| `storage.ts` | localStorage persistence, migration, pruning/quota handling |
| `storageAdapter.ts` | Storage adapter interface/contract |
| `storageKeys.ts` | Centralized localStorage/sessionStorage key names |
| `storageLogger.ts` | Storage error logging/emission hooks |
| `tomlRules.ts` | TOML rule import/export helpers |
| `useNewContractForm.ts` | Non-hook form helper logic for new-contract flow (see `hooks/useNewContractForm.ts`) |
| `useStorageAdapter.ts` | Hook/helper to access configured storage adapter |
| `StorageContext.tsx` | React context/provider for storage adapter |

_Notes:_ `lib/__tests__/` contains unit tests for `lib/` modules and is intentionally excluded from this responsibility table.

### `/hooks` — React Hooks

All React hooks live in `hooks/`. Non-hook helpers belong in `lib/`.

| File | Responsibility |
|---|---|
| `useAlerts.ts` | Alert history/state for a contract or view |
| `useAlertsWebSocket.ts` | Live alert ingestion via WebSocket (legacy/superseded transport path) |
| `useAnalytics.ts` | No-op analytics tracking hook |
| `useContractListState.ts` | Contract list search/filter/sort/pagination/selection state |
| `useContracts.ts` | Contract collection state and CRUD operations |
| `useExplorerPreference.ts` | Explorer preference state (persisted setting) |
| `useFreighter.ts` | Freighter extension detection/connection actions |
| `useFreighterConnection.ts` | Freighter connection status for forms/UI gates |
| `useFreighterStatus.ts` | Derived Freighter status for display |
| `useInfiniteScroll.ts` | IntersectionObserver-based infinite scroll helper |
| `useNewContractForm.ts` | New-contract form state/validation/submission flow |
| `useOnboardingTour.ts` | Onboarding tour state and progression |
| `useRecentlyViewed.ts` | Recently viewed contracts tracking |
| `useSortedLog.ts` | Timestamp sorting helper for log entries |
| `useWallet.ts` | Wallet public key/state access |
| `useWebSocket.ts` | Generic WebSocket connection/reconnect helper |

### `/types` — TypeScript Definitions

| File | Responsibility |
|---|---|
| `types/index.ts` | Shared app types inferred from `lib/schemas.ts` (and app-specific UI types) |

### Root Configuration Files

| File | Responsibility |
|---|---|
| `package.json` | Dependencies, scripts, project metadata |
| `tsconfig.json` | TypeScript configuration |
| `tailwind.config.ts` | Tailwind CSS theme/config |
| `next.config.mjs` | Next.js build configuration |
| `postcss.config.mjs` | PostCSS plugins (Tailwind) |
| `.eslintrc.json` | ESLint rules |
| `.env.example` | Environment variable template |
| `sentry.client.config.ts` | Client-side Sentry initialization/redaction |

### Documentation

| File | Responsibility |
|---|---|
| `README.md` | Project overview, setup, architecture, integration guide |
| `CONTRIBUTING.md` | Contribution workflow, conventions, PR/docs checklist |
| `ARCHITECTURE.md` | This area map / ownership guide |
| `DEPLOYMENT.md` | Deployment and local verification guidance |
| `GLOSSARY.md` | Terminology definitions |
| `TESTING.md` | Testing guidance |
| `CHANGELOG.md` | Release notes/changelog |
| `docs/adr/` | Architecture Decision Records (MADR) |
| `docs/ALERT_RULES.md` | Alert rule behavior/reference |
| `docs/FREIGHTER_INTEGRATION.md` | Freighter integration guide |
| `docs/MOCK_API_STRATEGY.md` | Mock/API strategy notes |

## Feature Areas & Key Files

### Wallet Integration

**Primary**: `components/FreighterConnect.tsx`, `hooks/useFreighter.ts`  
**Secondary**: `hooks/useFreighterConnection.ts`, `hooks/useFreighterStatus.ts`, `hooks/useWallet.ts`  
**Related**: `components/WalletStatusBadge.tsx`, `docs/FREIGHTER_INTEGRATION.md`

### Contract Management

**Primary**: `lib/storage.ts`, `lib/api.ts`, `hooks/useContracts.ts`  
**Secondary**: `app/contracts/new/page.tsx`, `app/contracts/[id]/page.tsx`, `app/contracts/page.tsx`  
**Related**: `components/ContractCard.tsx`, `components/ContractListToolbar.tsx`, `lib/contractCsv.ts`

### Alert Rules

**Primary**: `components/RuleBuilder.tsx`, `types/index.ts`, `lib/schemas.ts`  
**Secondary**: `app/contracts/[id]/page.tsx`, `components/EditRulesModal.tsx`, `components/CopyRulesModal.tsx`  
**Related**: `components/AlertRuleBadge.tsx`, `lib/ruleTemplates.ts`, `lib/tomlRules.ts`

### Alert Rules — RuleBuilder API Reference

`components/RuleBuilder.tsx` is the most complex component in the project. It lets users configure alert rules for a watched contract.

#### Props

| Prop | Type | Required | Description |
|------|------|----------|-------------|
| `rules` | `AlertRule[]` | Yes | The current list of alert rules for the contract. |
| `onChange` | `(rules: AlertRule[]) => void` | Yes | Callback fired whenever a rule is added, updated, or removed. Receives the full updated rules array. |
| `onRulesChanged?` | `(rules: AlertRule[], action: 'add' \| 'update' \| 'remove') => void` | No | Optional analytics hook fired after a rule add/update/remove. No behavior depends on it. |

#### Alert rule types (canonical source)

Do **not** maintain a hand-written rule-type union in this document. The canonical definitions live in:

- `lib/schemas.ts` — `AlertRuleTypeSchema` and `AlertRuleSchema` (runtime validation and source of truth)
- `types/index.ts` — `AlertRuleType` / `AlertRule` types inferred from schemas (TypeScript surface used by the app)

When adding/changing rule types or fields, update those modules first, then update `RuleBuilder.tsx` / `AlertRuleBadge.tsx` behavior and tests.

#### How to add a new AlertRuleType

1. `lib/schemas.ts` — Add the new type/value and any new fields to the canonical Zod schemas.
2. `types/index.ts` — Confirm inferred types expose the new fields (update only if app-specific type shape needs adjustment).
3. `components/RuleBuilder.tsx` — Add UI options, validation, and form inputs for the new rule type.
4. `components/AlertRuleBadge.tsx` — Add label/style/description mapping for the new rule type.
5. Tests/docs — Update rule-builder/alert-rule tests and relevant docs (`docs/ALERT_RULES.md`, this file if responsibilities changed).

#### Validation and duplicate-detection notes

RuleBuilder validates rule-specific required fields before adding/updating a rule and prevents duplicates using type-specific comparison logic (for example: threshold/value matching for transfer/fee rules, function-name matching for function rules, and one-instance constraints for singleton rule types). For exact behavior, see `components/RuleBuilder.tsx` and its tests.

### Webhook Delivery

**Primary**: `components/WebhookLog.tsx`, `lib/api.ts`  
**Secondary**: `app/contracts/[id]/page.tsx`  
**Related**: `components/WebhookLogCard.tsx`, `types/index.ts`

### Stellar Network Integration

**Primary**: `lib/stellar.ts`  
**Secondary**: `lib/api.ts`, `lib/explorer.ts`, `types/index.ts`  
**Related**: `components/NetworkBadge.tsx`

## When to Modify Each Area

| Task | Files to Change |
|---|---|
| Add new alert rule type | `lib/schemas.ts`, `types/index.ts` (if needed), `components/RuleBuilder.tsx`, `components/AlertRuleBadge.tsx`, tests/docs |
| Add new page/route | `app/*/page.tsx`, update navigation (`components/MobileNav.tsx`) and this file |
| Add new component | Create in `/components` (or `components/ui`/`components/skeletons`) and update this file |
| Add Stellar query/helper | Add function to `lib/stellar.ts` (or `lib/explorer.ts` for explorer-specific logic) |
| Add backend API call | Add function to `lib/api.ts` |
| Add/adjust persisted schema | `lib/schemas.ts`, `lib/storage.ts` (migration/versioning), related tests |
| Add type definition | Prefer `lib/schemas.ts` + inferred types in `types/index.ts`; keep in sync with Rust core |
| Update styling | `tailwind.config.ts`, `app/globals.css`, or component classes |
| Update environment setup | `.env.example`, `README.md`, `DEPLOYMENT.md`, `CONTRIBUTING.md` |

## Dependency Graph

```
Pages (app/*)
  ↓
Components (components/*)
  ↓
Hooks (hooks/*) / Context (lib/StorageContext.tsx)
  ↓
Business Logic (lib/*)
  ↓
Types/Schemas (types/index.ts, lib/schemas.ts)
  ↓
External APIs (Stellar, Backend)
```

Most changes flow from schema/types → logic/hooks → components → pages.

## LocalStorage Schema & Persistence (`lib/storage.ts`)

The web client persists user data in the browser's `localStorage`. All keys are centralized in `lib/storageKeys.ts` and prefixed with `txwatch_` to avoid collisions.

### Storage Keys

| Key | TypeScript Type | Description |
|---|---|---|
| `txwatch_contracts` | `WatchedContract[]` | Monitored smart contracts including contract ID, network, alert rules, and webhook settings. |
| `txwatch_alerts` | `AlertPayload[]` | Historical and simulated alert events across all monitored contracts. |
| `txwatch_storage_version` | `number` (serialized string) | Tracks the active schema version of the stored data for forward migrations. |

### Schema Versioning & Migrations

The schema version is managed via `CURRENT_STORAGE_VERSION` in `lib/storage.ts`.

- `getStorageVersion()` reads `txwatch_storage_version` (defaults to `0` if missing).
- Increment `CURRENT_STORAGE_VERSION` whenever a breaking schema change is introduced.
- `migrateStorage(migrations)` runs migration handlers in version order and then writes the new version.

### How to Write a New Migration Function

When modifying persistent data structures:

1. Increment `CURRENT_STORAGE_VERSION` in `lib/storage.ts`.
2. Add a migration step that loads, transforms, and saves the affected data.
3. Call `migrateStorage(...)` during startup/provider initialization before UI reads persisted data.

### Retention & Quota Policies

To prevent exceeding browser storage quotas, `lib/storage.ts` enforces retention/pruning and quota checks (including alert-age pruning and emergency per-contract trimming when nearing quota). See the implementation in `lib/storage.ts` for the exact limits and behavior.
