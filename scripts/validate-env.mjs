// Fail-fast environment check, run by the `prebuild` npm script before `next build`.
//
// lib/env.ts is the single source of truth for environment validation. It is loaded here
// through jiti so an invalid value fails before compilation with the same message the app
// would print. next.config.mjs no longer runs this check, so config load does not depend on it.
//
// jiti is a dev-only package. If it is missing (for example a runtime-only install), skip
// with a warning: `next build` still validates the same variables when it compiles lib/env.ts.

let createJiti
try {
  ;({ createJiti } = await import('jiti'))
} catch {
  console.warn('[validate-env] jiti is not installed; skipping the pre-build env check. next build still validates lib/env.ts.')
  process.exit(0)
}

const jiti = createJiti(import.meta.url)
await jiti.import('../lib/env.ts')
console.log('[validate-env] environment variables OK')
