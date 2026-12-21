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

## TypeScript types

All types live in `types/index.ts` and must stay in sync with the Rust structs in `stellar-txwatch-core`. Do not add fields here without a matching change in the core engine.

## Architecture decisions

Significant architectural decisions are recorded as ADRs in [`docs/adr/`](./docs/adr/README.md), using the MADR format. Read the existing ADRs before proposing changes in these areas:

- [ADR-0001: localStorage-first storage with optional core API](./docs/adr/0001-localstorage-first-storage.md)
- [ADR-0002: Freighter as the only supported wallet](./docs/adr/0002-freighter-only-wallet.md)

If your change introduces or reverses an architectural decision, add a new ADR from [`docs/adr/template.md`](./docs/adr/template.md) in the same PR.

## Pull requests

- Keep PRs focused - one feature or fix per PR
- All pages must be mobile responsive and dark-mode compatible
- Run `npm run build` before opening a PR - zero lint errors required
- Add a changelog entry under the `[Unreleased]` section in `CHANGELOG.md` for notable user-facing changes or new features
