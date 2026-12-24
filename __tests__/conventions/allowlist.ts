/**
 * Sanctioned exceptions for the conventions suite (issue #843).
 *
 * Every entry is a deliberate, reviewed exception. Each entry covers one rule
 * in one file, and the suite fails if an entry no longer matches anything, so
 * this list cannot quietly rot. See CONTRIBUTING.md ("Adding a sanctioned
 * convention exception") for the required workflow.
 */
import type { Exception } from './rules'

export const EXCEPTIONS: Exception[] = [
  // --- storage-key-literal -------------------------------------------------
  {
    file: 'hooks/useFreighterStatus.ts',
    rule: 'storage-key-literal',
    reason:
      "'txwatch:freighter-status' is a window CustomEvent name, not a storage key. It matches the txwatch prefix rule.",
  },
  {
    file: 'e2e/delete-contract.spec.ts',
    rule: 'storage-key-literal',
    reason:
      'Seeds and reads localStorage inside page.evaluate(), which runs in the browser and cannot import lib/storageKeys.ts. Revisit if the e2e suite gains a shared browser-side helper.',
  },

  // --- secret-literal --------------------------------------------------------
  {
    file: '__tests__/WebhookSecretToggle.test.tsx',
    rule: 'secret-literal',
    reason:
      "Placeholder webhook secret used to exercise the Show/Hide toggle. It is not a real credential.",
  },

  // --- direct-fetch ----------------------------------------------------------
  {
    file: 'lib/api.ts',
    rule: 'direct-fetch',
    reason: 'The sanctioned API wrapper. All app-to-backend traffic goes through apiFetch here.',
  },
  {
    file: 'lib/stellar.ts',
    rule: 'direct-fetch',
    reason:
      'Horizon and Soroban RPC requests to Stellar network endpoints, not to the txwatch backend.',
  },
  {
    file: 'app/contracts/[id]/page.tsx',
    rule: 'direct-fetch',
    reason:
      'Soroban RPC request for contract state on the detail page. Candidate to move into lib/stellar.ts.',
  },
  {
    file: 'app/settings/page.tsx',
    rule: 'direct-fetch',
    reason:
      'Connection probe against the user-entered API base URL, so it cannot use the configured wrapper. Candidate to move into lib/api.ts.',
  },
  {
    file: 'components/RuleBuilder.tsx',
    rule: 'direct-fetch',
    reason:
      'Token decimals and asset metadata lookups (external and internal endpoints). Candidate to move into lib/api.ts.',
  },
]
