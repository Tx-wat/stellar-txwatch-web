/**
 * Pure rule detectors for the repository "conventions" suite (issue #843).
 *
 * Lint cannot express these checks, so they run as a vitest suite. Each rule
 * takes in-memory source files and returns violations, which keeps the
 * detectors testable with seeded snippets (see conventions.test.ts).
 */
import fs from 'fs'
import path from 'path'

export const ROOT = path.resolve(__dirname, '..', '..')

export type RuleId = 'storage-key-literal' | 'secret-literal' | 'direct-fetch'

export interface SourceFile {
  /** Repo-relative path using forward slashes, e.g. `components/Foo.tsx`. */
  path: string
  content: string
}

export interface Violation {
  file: string
  line: number
  rule: RuleId
  snippet: string
}

/**
 * A sanctioned exception. It covers every violation of `rule` in `file`, so
 * it must be removed once the file is cleaned up (stale entries fail the suite).
 */
export interface Exception {
  file: string
  rule: RuleId
  reason: string
}

/** Any quoted string literal on a single line. */
const QUOTED_LITERAL = /(['"`])([^'"`\n]+)\1/g
/** Storage-style key names that must come from lib/storageKeys.ts. */
const TXWATCH_PREFIX = /^txwatch[_:][A-Za-z0-9_:-]+$/
/** Field names that indicate a credential or secret value. */
const SECRET_FIELD = /(api[_-]?key|secret|token|password|private[_-]?key|seed)/i
/** Long, token-shaped quoted literal. */
const TOKEN_LITERAL = /(['"`])([A-Za-z0-9+/_=-]{20,})\1/g
/** Stellar secret seed (strkey, version byte S). */
const STELLAR_SECRET_SEED = /\bS[A-Z2-7]{55}\b/
/** Shannon entropy (bits/char) at or above which a token literal is suspicious. */
const SECRET_ENTROPY_THRESHOLD = 3.5
/** Bare `fetch(` call, excluding `apiFetch(`, `.fetchX(` and similar. */
const FETCH_CALL = /(?<![A-Za-z0-9_$])fetch\(/

export function shannonEntropy(value: string): number {
  const counts = new Map<string, number>()
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1)
  let bits = 0
  for (const n of counts.values()) {
    const p = n / value.length
    bits -= p * Math.log2(p)
  }
  return bits
}

function isCommentLine(line: string): boolean {
  const trimmed = line.trim()
  return trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')
}

function lineViolations(
  rule: RuleId,
  line: string,
  storageKeyValues: ReadonlySet<string>
): string[] {
  if (rule === 'storage-key-literal') {
    const hits: string[] = []
    for (const match of line.matchAll(QUOTED_LITERAL)) {
      const value = match[2]
      if (storageKeyValues.has(value) || TXWATCH_PREFIX.test(value)) hits.push(value)
    }
    return hits
  }

  if (rule === 'secret-literal') {
    const hits: string[] = []
    if (STELLAR_SECRET_SEED.test(line)) hits.push('stellar secret seed')
    if (SECRET_FIELD.test(line)) {
      for (const match of line.matchAll(TOKEN_LITERAL)) {
        if (shannonEntropy(match[2]) >= SECRET_ENTROPY_THRESHOLD) hits.push(match[2])
      }
    }
    return hits
  }

  // direct-fetch
  return !isCommentLine(line) && FETCH_CALL.test(line) ? ['fetch('] : []
}

/**
 * Scans `files` for one rule. `storageKeyValues` is only used by the
 * `storage-key-literal` rule, to match exact key values such as `txwatch_theme`.
 */
export function findViolations(
  rule: RuleId,
  files: SourceFile[],
  storageKeyValues: readonly string[] = []
): Violation[] {
  const keys = new Set(storageKeyValues)
  const violations: Violation[] = []
  for (const file of files) {
    file.content.split('\n').forEach((line, index) => {
      for (const hit of lineViolations(rule, line, keys)) {
        violations.push({
          file: file.path,
          line: index + 1,
          rule,
          snippet: hit,
        })
      }
    })
  }
  return violations
}

/** Splits violations into unexpected ones and exceptions that no longer match anything. */
export function applyExceptions(
  violations: Violation[],
  exceptions: Exception[]
): { unexpected: Violation[]; unused: Exception[] } {
  const matchesException = (v: Violation) =>
    exceptions.some((e) => e.file === v.file && e.rule === v.rule)
  const unexpected = violations.filter((v) => !matchesException(v))
  const unused = exceptions.filter(
    (e) => !violations.some((v) => v.file === e.file && v.rule === e.rule)
  )
  return { unexpected, unused }
}

/** Human-readable, pointed messages naming file and line. */
export function formatViolations(violations: Violation[]): string[] {
  return violations.map(
    (v) =>
      `${v.file}:${v.line} [${v.rule}] matched "${v.snippet}" — use the sanctioned module, or record an exception (see CONTRIBUTING.md#adding-a-sanctioned-convention-exception)`
  )
}

export function describeException(e: Exception): string {
  return `${e.file} [${e.rule}] — no longer has violations; remove this exception`
}

export interface CollectOptions {
  /** Repo-relative directories to scan recursively. */
  dirs: string[]
  /** Repo-relative files to include regardless of directory. */
  files?: string[]
  /** File extensions without the dot. */
  exts: string[]
  /** Repo-relative path prefixes to skip, e.g. `__tests__/conventions`. */
  excludePrefixes?: string[]
  /** Directory base names to skip anywhere in the tree, e.g. `__tests__`. */
  skipDirNames?: string[]
}

const ALWAYS_SKIPPED = new Set(['node_modules', '.next', '.git'])

export function collectFiles(options: CollectOptions): SourceFile[] {
  const excludePrefixes = options.excludePrefixes ?? []
  const skipDirNames = new Set([...ALWAYS_SKIPPED, ...(options.skipDirNames ?? [])])
  const extPattern = new RegExp(`\\.(${options.exts.join('|')})$`)
  const found = new Set<string>()

  const walk = (relDir: string) => {
    const absDir = path.join(ROOT, relDir)
    if (!fs.existsSync(absDir)) return
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const rel = path.posix.join(relDir, entry.name)
      if (excludePrefixes.some((p) => rel === p || rel.startsWith(`${p}/`))) continue
      if (entry.isDirectory()) {
        if (!skipDirNames.has(entry.name)) walk(rel)
      } else if (extPattern.test(entry.name)) {
        found.add(rel)
      }
    }
  }

  options.dirs.forEach(walk)
  for (const file of options.files ?? []) {
    if (fs.existsSync(path.join(ROOT, file))) found.add(file)
  }

  return [...found]
    .filter((rel) => !excludePrefixes.some((p) => rel === p || rel.startsWith(`${p}/`)))
    .sort()
    .map((rel) => ({
      path: rel,
      content: fs.readFileSync(path.join(ROOT, rel), 'utf8'),
    }))
}
