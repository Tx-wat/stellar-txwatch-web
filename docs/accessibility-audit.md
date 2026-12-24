# Accessibility audit

Checklists for the focus-ring (#755), touch-target (#757) and heading (#758)
audits, plus the toast live-region behaviour (#756). Shared class strings live
in `lib/a11y.ts`; the ring colour is the `focus` token in `tailwind.config.ts`.

## Focus-visible ring (#755)

`FOCUS_RING` = `focus:outline-none focus-visible:ring-2 focus-visible:ring-focus
focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900`. It shows only for
keyboard focus. `components/ui/Button` has an equivalent ring built in.

Audited controls (ring applied):

- [x] `ui/Button` (all variants)
- [x] `CopyButton`
- [x] `SortToggle`
- [x] `ToastProvider`: per-toast dismiss, "Dismiss all"
- [x] `ContractCard`: "Contract actions" button, context-menu items
- [x] `WebhookLog`: rule filter buttons, "Clear dates", "Export CSV"

Not yet audited (add `FOCUS_RING` when touching them): form inputs and selects
with their own `focus:ring-*` classes, modal action buttons, `MobileNav`,
`RuleBuilder` toggles, table row actions outside `WebhookLog`.

Checked by `__tests__/accessibility/focusRing.test.tsx` (classes on focus) and
`e2e/accessibility.spec.ts` (tabbing through add-contract and alerts).

## Touch targets (#757)

`.hit-area` (`HIT_AREA` in `lib/a11y.ts`, defined in `app/globals.css`) adds an
invisible `::after` overlay of at least 44x44 px centred on the control. The
visible size, padding and table row height do not change.

Audited controls (hit area applied):

- [x] `CopyButton` (alert rows, detail views)
- [x] `SortToggle`
- [x] Toast dismiss (✕)
- [x] `ContractCard` "Contract actions" (⋮)

Still to do: row-expand controls and other compact table actions, `WebhookLogCard`
reveal toggles. Checked by the `mobile hit areas` test in `e2e/accessibility.spec.ts`.

## Headings (#758)

Convention (also in CONTRIBUTING.md): one `h1` per route naming the page; sections
under it are `h2`; subsections `h3`; never skip a level. Dialog titles are `h2`.
Components never render an `h1` except the shared page headers
(`ContractListToolbar`, `ContractHeader`). `ContractCard` titles are `h3`, so the page
supplies an `h2` above the list (the dashboard and flat contracts list use a
visually hidden `h2`).

Changes: landing-page feature titles `h3` to `h2`; modal titles (`DeleteContractModal`,
`BulkDeleteModal`, `ClearHistoryModal`, `CopyRulesModal`, `EditDetailsModal`,
`EditRulesModal`, `ContractQrModal`, `OnboardingTour`, the detail page's modals,
`RuleBuilder` save-template) `h3` to `h2`; `EmptyState` `h3` to `h2`; `RuleBuilder`
template headings `h4` to `h3`. Only the heading level changed, not the classes.

Guard: `__tests__/accessibility/headingOrder.test.tsx` (sources) and the
`heading structure` tests in `e2e/accessibility.spec.ts` (rendered routes).

## Toasts (#756)

The toast stack is a `role="region"` labelled "Notifications" with no live
semantics of its own. Each toast is its own live region: confirmations and info
are `role="status"` (`aria-live="polite"`), errors are `role="alert"`
(`aria-live="assertive"`), all `aria-atomic="true"`. A new toast is announced once;
dismissing one, or the stack re-ordering, announces nothing. DOM order is visual
stacking order (oldest first). Tests: `__tests__/ToastProvider.test.tsx`.
