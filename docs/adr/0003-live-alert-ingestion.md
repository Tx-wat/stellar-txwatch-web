# ADR-0003: Live alert ingestion transport (SSE) and credential handling

- **Status:** Accepted
- **Date:** 2026-12-20
- **Deciders:** stellar-txwatch-web maintainers
- **Related:** [ADR-0001](./0001-localstorage-first-storage.md), [docs/FREIGHTER_INTEGRATION.md](../FREIGHTER_INTEGRATION.md), [README.md](../../README.md), `hooks/useAlertsWebSocket.ts` (superseded WebSocket path), `hooks/useWebSocket.ts`, `app/settings/page.tsx`, [stellar-txwatch-core](https://github.com/Tx-wat/stellar-txwatch-core) (stream protocol / alert delivery)

## Context and Problem Statement

The dashboard needs to show newly delivered alerts without requiring a manual page refresh when a running `stellar-txwatch-core` instance is available. The core service owns chain monitoring and alert delivery; the web client only renders stored/received alert state.

Which transport should the web client use for live alert ingestion from core, and how should credentials be handled for that connection in a browser-only dashboard?

## Decision Drivers

- The browser client must work with core's authenticated stream protocol and real-world browser constraints.
- The dashboard must remain usable in local/mock mode with no backend (ADR-0001).
- Credential handling must avoid leaking secrets into URLs/query strings and must be compatible with the browser surface area.
- Failure of the live stream must not break alert history rendering.
- Keep the client transport simple and aligned with one-way server-to-client alert delivery.

## Considered Options

1. **Server-Sent Events (SSE) stream from core, with explicit fallback to stored history**
2. **Browser WebSocket broker/client path**
3. **Polling endpoint (periodic HTTP fetch)**

## Decision Outcome

Chosen option: **1. Server-Sent Events (SSE) stream from core, with explicit fallback to stored history**, because alert ingestion is a one-way server-to-client event stream and SSE matches core's stream protocol and browser event-delivery model without introducing a bidirectional broker protocol.

### Transport and protocol

- The web client consumes core's live alert stream over SSE (HTTP `text/event-stream`) using the core stream endpoint contract (see core protocol docs in [stellar-txwatch-core](https://github.com/Tx-wat/stellar-txwatch-core); align endpoint path and event taxonomy with the core implementation).
- The event payload shape is the existing `AlertPayload` contract (`types/index.ts` / core alert payload), so received events can be stored through the same storage adapter path as locally recorded alerts.
- The existing WebSocket hooks (`hooks/useAlertsWebSocket.ts`, `hooks/useWebSocket.ts`) represent a superseded browser transport approach and should not be extended for new protocol work; new live-ingestion work should follow this SSE decision.

### Credential handling

- The SSE connection is authenticated using core's configured credential mechanism for the stream endpoint. Credentials are supplied via HTTP headers (for example an `Authorization: Bearer <token>` API key) by a browser-capable SSE client/fetch-event-source layer; credentials must **not** be placed in query-string URLs.
- The API key is stored only in browser local storage under the existing app setting (`txwatch_api_key`, managed by `lib/storage.ts`) and is configured from the Settings page. It is treated as a local secret: never log it, never embed it in URLs, and never include it in exported diagnostics.
- When no API key / stream configuration is present, the client must not attempt authenticated live ingestion and remains in local/stored-history mode.

### Fallback semantics (unavailable stream)

- **Fallback is explicit and non-destructive:** if the SSE stream is unavailable (no URL configured, network error, server unavailable, unauthorized, or stream disconnect), the dashboard continues to render stored alert history from local storage / the configured storage adapter unchanged.
- Live ingestion is best-effort. A failed or disconnected stream must not clear, overwrite, or block access to previously stored alerts.
- Reconnection may be attempted for transient failures, but authentication failures require user correction (update API key/settings) before retry; the UI should surface the error state.
- Because live delivery is at-most-once from the client's perspective during disconnect windows, operators should treat stored history as the durable UI record and rely on core-side delivery records for authoritative delivery state.

### Consequences

- Good, because SSE fits one-way alert delivery and keeps client complexity lower than a WebSocket broker protocol.
- Good, because fallback to stored history preserves the local-first/offline-friendly behavior defined by ADR-0001.
- Good, because credential handling is explicit (settings-managed API key, header-based auth, no secrets in URLs).
- Bad, because browser `EventSource` has limited native header support, so an SSE abstraction that supports headers may be required.
- Bad, because stream unavailability can delay live updates; users may see only stored history until reconnect.
- Bad, because maintaining both a legacy WS path and an SSE decision during migration requires clear deprecation boundaries.

### Confirmation

- Code review: live ingestion changes use SSE transport semantics and do not send credentials in query params.
- Code review/tests: when stream connection fails or is disabled, stored-history rendering paths continue to read from the storage adapter/local storage without mutation.
- Stream-hook tests (when present/updated) assert the fallback contract: unavailable/unauthorized stream => no crash, no stored-history loss, surfaced error state.

## Pros and Cons of the Options

### 1. SSE stream (chosen)

- Good, because it is a natural fit for server-push alert events.
- Good, because it reuses HTTP semantics and aligns with core stream protocol.
- Bad, because custom header auth may require a small client wrapper.

### 2. WebSocket broker/client path

- Good, because bidirectional messaging is possible.
- Bad, because alert ingestion is one-way and does not need bidirectional protocol complexity.
- Bad, because auth/reconnect/error semantics were easy to drift (the existing WS hook is now treated as superseded).

### 3. Polling endpoint

- Good, because it is simple to implement with plain HTTP.
- Bad, because it adds latency and unnecessary request load.
- Bad, because it complicates near-real-time UX and still needs credential handling.

## More Information

- Core protocol reference: [stellar-txwatch-core](https://github.com/Tx-wat/stellar-txwatch-core) (stream/alert delivery protocol documentation).
- Web settings/UI surface for API key: `app/settings/page.tsx`.
- Integration/fallback context: [README.md](../../README.md) and [docs/FREIGHTER_INTEGRATION.md](../FREIGHTER_INTEGRATION.md).

Revisit this decision if core adopts a bidirectional control channel that requires client-to-server messages beyond simple stream subscription/authentication.
