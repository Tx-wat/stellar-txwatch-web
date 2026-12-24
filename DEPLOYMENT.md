# Deployment

## Supported local verification loop (works today)

On a clean clone, the supported verification path is the Next.js app itself (no Docker image or web health endpoint is shipped in this tree):

```bash
npm ci
cp .env.example .env.local   # optional: set NEXT_PUBLIC_* values as needed
npm run lint
npm run build
npm run start -- --port 3000
```

Expected result:
- `npm run lint` exits with no lint errors.
- `npm run build` completes a production Next.js build.
- `npm run start -- --port 3000` serves the app at `http://localhost:3000/`.

For a quick typecheck-only pass, run `npx tsc --noEmit`.

## Vercel one-click deploy

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/import/github?repo-url=https://github.com/Tx-wat/stellar-txwatch-web)

1. Click the button above or go to [Vercel](https://vercel.com/new) and import this repository.
2. Vercel will automatically detect it's a Next.js project and configure the build settings.
3. Add the required environment variables in the Vercel dashboard (Project Settings → Environment Variables):
   - `NEXT_PUBLIC_API_URL` — optional, base URL of the txwatch-core API
4. Click **Deploy**.

Vercel will provide a preview URL after the first deploy. Push to `main` to trigger production deployments.

## Docker deployment (aspirational — not yet in this tree)

> **Status:** No `Dockerfile` or `docker-compose.yml`/Compose profile exists in this repository today. Do not expect the commands below to work until the tracked artefacts land. Tracking: [#116](https://github.com/Tx-wat/stellar-txwatch-web/issues/116) (Dockerfile/container packaging).

**Expected artefact shape (when implemented):**
- `Dockerfile` — multi-stage Next.js build (builder + runtime), exposing port `3000`, running as a non-root user.
- Optional `docker-compose.yml` — a `web` service building from the repo Dockerfile, mapping `3000:3000`, and passing `NEXT_PUBLIC_API_URL`/`NEXT_PUBLIC_HOST_URL` as environment. No Compose file is present yet; add/track it alongside [#116](https://github.com/Tx-wat/stellar-txwatch-web/issues/116) before documenting concrete `docker compose` commands.

Representative Dockerfile shape (example only; not a committed artefact):

```dockerfile
# Stage 1: Build
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: Run
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
RUN chown -R node:node /app
USER node
CMD ["npm", "run", "start", "--", "--port", "3000"]
```

Once a Dockerfile is committed, the expected build/run commands are:

```bash
docker build -t stellar-txwatch-web .
docker run -p 3000:3000 \
  -e NEXT_PUBLIC_API_URL=https://your-core-instance.example.com \
  stellar-txwatch-web
```

### Production considerations

- Set `NEXT_PUBLIC_API_URL` to point at your running `stellar-txwatch-core` instance.
- Ensure the container has outbound access to Horizon and Soroban RPC endpoints.
- Use a process manager (PM2, systemd) or Vercel for production hosting.

## Production readiness checklist

The **Settings** page includes a *Production Readiness* panel. It checks this deployment against the list below, using observed state rather than documentation alone:

- required environment variables are valid
- security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) are set on the app origin
- a Content Security Policy is enforced or rolled out in report-only mode
- Sentry error tracking is configured (`NEXT_PUBLIC_SENTRY_DSN`)
- CI bundle size budgets pass (not verifiable in the app, so it shows a warning and links to CI)
- browser storage is available
- a backend URL has a stored API key

Each item links to the file that owns it. The evaluation logic is in `lib/readiness.ts`.

## Environment variable checklist

| Variable | Required | Default | Description |
|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | No | `''` (empty) | Base URL of the txwatch-core API. Empty string = local/mock mode. |
| `NEXT_PUBLIC_HOST_URL` | No | `http://localhost:3000` | Base URL for the app (used in explorer links). |
| `NEXT_PUBLIC_ANALYTICS_ID` | No | — | Analytics tracking ID (e.g., Google Analytics). |

**All other environment variables** are consumed by the app at runtime from `.env.local` or the deployment platform's dashboard.

## Pointing `NEXT_PUBLIC_API_URL` at a running stellar-txwatch-core instance

Set `NEXT_PUBLIC_API_URL` to the base URL of your backend API, e.g.:

```
NEXT_PUBLIC_API_URL=https://api.mainnet.stellar-txwatch.com
```

The app (`lib/api.ts`) reads this value via `process.env.NEXT_PUBLIC_API_URL ?? ''`. When set:

- Contract registration and alert rule sync use the backend API.
- Webhook delivery history is fetched from the backend.
- The app operates in **API mode** (see [README.md](README.md#api-mode)).

If the backend is unreachable, API calls will return HTTP error messages (see [API error codes](#api-error-codes)).

## Health check / availability verification

This web repo does **not** expose a dedicated web health route (for example, there is no `/healthz` or `/api/health` route in `app/`). Do not configure liveness probes against a web health path that does not exist.

Recommended checks today:
- **Web app (this repo):** use the local verification loop above (`npm run build` + `npm run start`) and confirm `GET /` returns the dashboard. For container/platform probes once a Docker image exists, probe `GET /` on port `3000`.
- **Backend (stellar-txwatch-core):** if you run the core API, add/use a backend health endpoint such as `GET /healthz` returning `200 OK` on the core service and point load balancer / Kubernetes / Docker health checks at that backend endpoint. This is backend behaviour, not a web-route guarantee.

Example backend probe (core service, aspirational for this repo):

```http
GET /healthz
200 OK
```

The web dashboard's availability depends on the Next.js process serving routes successfully; overall system availability also depends on the configured core API, Horizon, and Soroban RPC endpoints.
