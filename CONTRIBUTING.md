# Contributing to stellar-txwatch-web

Thanks for your interest in contributing! This is the web dashboard for the [Tx-wat](https://github.com/Tx-wat) org.

## Sister repos

| Repo | Description |
|------|-------------|
| [stellar-txwatch-core](https://github.com/Tx-wat/stellar-txwatch-core) | Rust monitoring engine |
| [stellar-txwatch-contracts](https://github.com/Tx-wat/stellar-txwatch-contracts) | Soroban smart contracts |
| [stellar-txwatch-web](https://github.com/Tx-wat/stellar-txwatch-web) | This repo - Next.js dashboard |

## Local setup

```bash
git clone https://github.com/Tx-wat/stellar-txwatch-web
cd stellar-txwatch-web
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Checks

These are the same commands CI runs (`.github/workflows/ci.yml`), so a green run
locally means a green run there. Run them before opening a pull request:

| Command | What it does |
|---------|--------------|
| `npm run lint` | ESLint (`next lint`) |
| `npm run typecheck` | `tsc --noEmit` over application code |
| `npm run typecheck:tests` | `tsc --noEmit` over test files (`tsconfig.tests.json`) |
| `npm run format:check` | Prettier in check mode; fails if a file is not formatted |
| `npm run format` | Prettier in write mode; fixes what `format:check` reports |
| `npm test` | Vitest unit and component tests |
| `npm run build` | Production build |
| `npm run test:e2e` | Playwright end-to-end tests |

### Type-checking tests

`tsconfig.json` leaves test files out of the program, and Vitest strips types
without checking them, so a type error in a test would otherwise only show up as
a confusing runtime failure. `tsconfig.tests.json` extends the base config and
includes `__tests__/`, `*.test.ts` and `*.test.tsx`. When `npm run typecheck:tests`
fails, fix the test (or the import it drifted from), then re-run it; CI runs it
right after `npm run typecheck`.

## End-to-end tests (Playwright)

`playwright.config.ts` defines these projects:

| Project | When it runs |
|---------|--------------|
| `chromium` | always |
| `firefox` | always |
| `webkit` | only with `PLAYWRIGHT_WEBKIT=1` (needs `npx playwright install webkit` and the system libraries WebKit requires) |

```bash
npx playwright install chromium firefox   # once
npm run test:e2e                          # all projects
npx playwright test --project=firefox     # one project
PLAYWRIGHT_WEBKIT=1 npm run test:e2e      # include WebKit
```

**Retry policy.** Retries are on in CI only (`retries: 2`) and off locally, so a
local failure is reported immediately. A test that passes on retry is reported
as flaky: treat that as a bug to fix, not a pass.

**Failure artifacts.** A test that fails keeps a trace, a video and a screenshot
(`trace` and `video` are `retain-on-failure`, `screenshot` is
`only-on-failure`); passing tests keep nothing. Everything is written to
`test-results/`, and the HTML report to `playwright-report/`. Both are
gitignored.

- Open the last HTML report: `npm run test:e2e:report` (locally it also opens
  itself when a run fails).
- Open one trace: `npx playwright show-trace test-results/<test-folder>/trace.zip`.
- In CI, a failing run uploads `playwright-report/` and `test-results/` as the
  `playwright-artifacts` artifact on the workflow run (kept 14 days). Download
  it, unzip it, and use the two commands above.

## Requirements

- Node.js 18+
- [Freighter wallet extension](https://www.freighter.app/) for wallet-gated features

## Branch naming

```
feat/<short-description>
fix/<short-description>
chore/<short-description>
```

## Commit style

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(component): add X
fix(page): correct Y
chore: update deps
```

Releases are automated with [release-please](https://github.com/googleapis/release-please): commits on `main` are collected into a release PR that bumps the version and updates `CHANGELOG.md`. Merging it tags the release, publishes GitHub release notes and pushes the Docker image to GHCR. `feat` bumps the minor version, `fix` the patch, and a `!` / `BREAKING CHANGE:` footer the major (the minor while still on `0.x`).

## CI

Workflows are in `.github/workflows/`:

- `ci.yml`: lint, type-check, build, and the bundle-size check on pull requests.
- `test.yml`: `npm test` on every push and pull request.

### Cancellation

Each workflow has a concurrency group keyed on the pull request number, or on the branch when there is
no pull request. The behaviour is:

- **Pull request runs** cancel any earlier run for the same pull request as soon as a new commit is
  pushed. Only the latest commit's run finishes.
- **Branch push runs** are not cancelled. Each push runs to completion, so `main` always has a finished
  result for every merge.

Each job has a timeout (`timeout-minutes`) so a hung runner cannot run up cost: 15 minutes for tests,
30 minutes for lint, type-check and build, and 20 minutes for the bundle-size check. If a job legitimately
needs longer, raise its timeout in the same pull request and say why.

## Build-time environment check

`npm run build` runs `prebuild` first (`scripts/validate-env.mjs`), which loads `lib/env.ts` and fails with a
readable list of invalid variables before compilation starts. `next.config.mjs` does not validate the
environment and does not import the bundle analyzer unless `ANALYZE=true`, so the config loads without
dev-only packages. `lib/env.ts` still validates when the app compiles, so `next build` run directly also fails
on bad values.

## Bundle size budgets

Per-route first-load JS budgets are defined in [`.size-limit.cjs`](./.size-limit.cjs). The `Bundle size`
job in `.github/workflows/ci.yml` runs on every pull request. It builds the PR branch and the base branch,
comments the per-route size diff on the PR, and fails when any budget is exceeded.

To check locally, run `npm run build` followed by `npm run size`.

### Changing a budget

- **Raising a limit** (a new feature legitimately adds weight): edit the `limit` for that route in
  `.size-limit.cjs`, and explain the increase in the PR description. Reviewers should confirm the
  growth is intended.
- **Lowering a limit** (after a lazy-loading or optimisation change): lower the `limit` to a value just
  above the new measured size, so future regressions are caught. Run `npm run size` to read the measured
  sizes before choosing the number.
- Do not raise a limit only to make CI pass. Find the chunk that grew first.

## TypeScript types

All types live in `types/index.ts` and must stay in sync with the Rust structs in `stellar-txwatch-core`. Do not add fields here without a matching change in the core engine.

## Constants

Storage quotas, retention windows, caps, length limits and health-check thresholds live in
[`lib/constants.ts`](./lib/constants.ts). Put any new bound there, and import it wherever it is used. Do not
redefine it locally, including in schemas (`lib/schemas.ts`), storage code (`lib/storage.ts`) or forms.
`lib/__tests__/constantsParity.test.ts` fails if a bounded constant is defined anywhere else or if a schema
limit drifts from its constant. Add new names to its `BOUNDED_CONSTANTS` list when you add a bound.

UI-only `maxLength` values on individual inputs are not part of this convention.

## Architecture decisions

Significant architectural decisions are recorded as ADRs in [`docs/adr/`](./docs/adr/README.md), using the MADR format. Read the existing ADRs before proposing changes in these areas:

- [ADR-0001: localStorage-first storage with optional core API](./docs/adr/0001-localstorage-first-storage.md)
- [ADR-0002: Freighter as the only supported wallet](./docs/adr/0002-freighter-only-wallet.md)
- [ADR-0003: Live alert ingestion transport (SSE) and credential handling](./docs/adr/0003-live-alert-ingestion.md)

If your change introduces or reverses an architectural decision, add a new ADR from [`docs/adr/template.md`](./docs/adr/template.md) in the same PR.

## Repository hygiene

- Do not commit local tool settings (for example `.claude/settings.local.json`), session scratch files, or one-off helper scripts.
- Do not commit build caches or generated artifacts such as `*.tsbuildinfo`; they are regenerated locally and in CI.
- Keep PR descriptions, notes, and temporary scripts out of the repository. Use the PR body or an issue comment instead.
- If you generate a local artifact that should never be tracked, add a matching ignore rule in `.gitignore` as part of the same change.

## Pre-commit hook

The `.husky/pre-commit` hook runs `lint-staged` on staged `*.ts` and `*.tsx` files only: ESLint with `--fix`,
then Prettier. Both use on-disk caches under `node_modules/.cache/`, so repeat commits only re-process files
that changed. CI runs the same lint and format checks and stays the authoritative gate.

### Skipping the pre-commit hook

Use the escape hatch only when the hook is blocking you for a reason unrelated to your change, for example a
known-slow format pass or a broken local toolchain. Do not use it to avoid fixing lint errors.

```sh
SKIP_HOOKS=1 git commit -m "..."
SKIP_HOOKS=1 SKIP_REASON="prettier cache corrupted, fixing in #123" git commit -m "..."
```

When `SKIP_HOOKS=1` is set, the hook prompts for a reason if none is given in `SKIP_REASON`. Each skip is
appended to `.git/skipped-hooks.log` with a UTC timestamp and the reason. Run the lint and format checks
yourself before pushing (`npx lint-staged` on the staged files, or `npm run lint`), because CI will fail the
pull request otherwise.

## Pull requests

- Keep PRs focused - one feature or fix per PR
- All pages must be mobile responsive and dark-mode compatible
- Run `npm run build` before opening a PR - zero lint errors required
- Add a changelog entry under the `[Unreleased]` section in `CHANGELOG.md` for notable user-facing changes or new features

## Docs and release notes

- **Doc accuracy (deploy/setup):** when changing deployment or setup docs, verify every command and file/path reference against the current tree. Do not leave unannotated references to absent artefacts; mark aspirational items with a tracking-issue link and expected shape.
- **Architecture area map:** when adding, renaming, or removing files under `app/`, `components/`, `hooks/`, `lib/`, or `types/`, refresh `ARCHITECTURE.md` in the same PR. Before merging, do a quick tree-diff check (for example `find app components hooks lib types -maxdepth 2 -type f | sort`) against the tables and either add the file or note an intentional exclusion.
- **Release notes:** when cutting or reviewing release notes, call out doc-only changes that affect setup/deploy steps and record the verification commands that were run.
