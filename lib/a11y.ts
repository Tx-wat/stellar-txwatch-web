/**
 * Shared accessibility class strings.
 *
 * FOCUS_RING is the project-wide keyboard focus indicator: a 2px ring in the
 * `focus` colour token (tailwind.config.ts) with an offset so it stays visible
 * on both dark and light surfaces. It only shows for keyboard focus
 * (`focus-visible`), never on mouse clicks. Apply it to every interactive
 * element that does not already use `Button` (which includes an equivalent ring).
 *
 * HIT_AREA grows the pointer target of an icon-only or compact control to at
 * least 44x44 CSS px without changing layout: it adds an invisible ::after
 * overlay (see `.hit-area` in app/globals.css) rather than padding.
 */
export const FOCUS_RING =
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900'

export const HIT_AREA = 'hit-area'

/** Minimum touch target edge, in CSS px (WCAG 2.5.5 / Apple HIG). */
export const MIN_TARGET_PX = 44
