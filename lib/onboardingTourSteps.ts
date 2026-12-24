/**
 * Data-driven registry of onboarding tour steps (issue #844).
 *
 * Every primary route should have at least one step. The inventory test in
 * __tests__/onboardingTourSteps.test.ts fails when a new page ships without one.
 *
 * `selector` must match a `data-tour-*` attribute in the app source. The test
 * checks this, so renaming a target cannot silently break the tour.
 */

export interface TourStep {
  id: string
  /** Route the step describes. Dynamic routes contain `[param]` segments. */
  route: string
  title: string
  description: string
  /** CSS selector for the spotlight target, e.g. `[data-tour-add-contract]`. */
  selector: string
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'add-contract',
    route: '/contracts',
    title: 'Add Your First Contract',
    description: 'Click "Add Contract" to register a Soroban contract for monitoring',
    selector: '[data-tour-add-contract]',
  },
  {
    id: 'new-contract-form',
    route: '/contracts/new',
    title: 'Fill In the Contract Details',
    description: 'Enter the contract ID and network. Validation runs before you save.',
    selector: '[data-tour-new-contract-form]',
  },
  {
    id: 'configure-rules',
    route: '/contracts/[id]',
    title: 'Configure Alert Rules',
    description: 'Set up rules to trigger alerts on specific contract events',
    selector: '[data-tour-configure-rules]',
  },
  {
    id: 'test-webhook',
    route: '/contracts/[id]',
    title: 'Test Your Webhook',
    description: 'Send a test payload to verify your webhook endpoint is working',
    selector: '[data-tour-test-webhook]',
  },
  {
    id: 'dashboard-overview',
    route: '/dashboard',
    title: 'Watch the Dashboard',
    description: 'Contract stats and recent activity update here in real time',
    selector: '[data-tour-dashboard]',
  },
  {
    id: 'alerts-feed',
    route: '/alerts',
    title: 'Review the Alert Feed',
    description: 'Every alert from every registered contract appears in one feed',
    selector: '[data-tour-alerts-feed]',
  },
  {
    id: 'compare-contracts',
    route: '/contracts/compare',
    title: 'Compare Contracts',
    description: 'Put two contracts side by side to compare their rules and alert counts',
    selector: '[data-tour-compare-contracts]',
  },
  {
    id: 'settings-api-key',
    route: '/settings',
    title: 'Connect to the Backend',
    description: 'Save the API key that authenticates this dashboard with txwatch-core',
    selector: '[data-tour-settings-api-key]',
  },
  {
    id: 'settings-test-connection',
    route: '/settings',
    title: 'Check the Connection',
    description: 'Test the connection to the backend when something looks wrong',
    selector: '[data-tour-settings-test-connection]',
  },
]

/** True when the step's route is a concrete path the tour can navigate to. */
export function isNavigableRoute(route: string): boolean {
  return !route.includes('[')
}
