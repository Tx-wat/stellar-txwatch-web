# Terminology Glossary

This glossary defines key terms used in the stellar-txwatch project to help new contributors understand the codebase and documentation.

## Blockchain & Stellar

**Stellar**
The open-source blockchain network that powers this project. Stellar is designed for fast, low-cost payments and asset transfers.

**Soroban**
Stellar's smart contract platform. Soroban contracts are WebAssembly (WASM) programs that run on the Stellar network and can be invoked by transactions.

**Horizon**
Stellar's REST API for querying blockchain data. Horizon provides access to account information, transaction history, ledger entries, and other on-chain data.

**Contract ID**
A unique identifier for a Soroban smart contract on the Stellar network. Contract IDs start with the letter `C` and are 56 characters long (base-32 encoded).

**Mainnet**
The production Stellar network where real transactions occur and assets have real value. Used for live deployments.

**Testnet**
A test network for Stellar development and testing. Testnet uses test lumens (XLM) with no real value, allowing developers to experiment safely.

**Futurenet**
An experimental Stellar network for testing new features and protocol changes before they reach Testnet or Mainnet.

## TxWatch Concepts

**Alert Rule**
A condition that triggers a webhook notification when matched. Examples include large transfers, specific function calls, admin actions, or failed transactions.

**Webhook**
An HTTP POST request sent to a registered URL when an alert rule fires. The webhook payload contains details about the triggered event (transaction hash, amount, function name, etc.).

**Webhook Payload**
The JSON data sent in a webhook POST request. Contains information like contract ID, rule type, transaction hash, function name, and timestamp.

**Contract Registration**
The process of adding a Soroban contract to TxWatch monitoring. Once registered, the contract's transactions are monitored for matching alert rules.

**Alert History**
A log of all webhook deliveries and alert events for a registered contract. Shows which rules fired, when they fired, and delivery status.

**Delivery History**
A record of webhook POST attempts to the registered endpoint, including HTTP status codes, response times, and retry attempts.

## Rules & Alert Taxonomy

**Rule Type (`rule_type`)**
The kind of condition an alert rule checks, such as `AnyTransaction`, `LargeTransfer`, `FunctionCalled`, `AdminFunctionCalled`, `TransactionFailed`, `HighFee`, `SorobanInvocation`, `InsufficientFunds`, `SourceAccountMatch`, or `TimeWindow`. The canonical list is `AlertRuleTypeSchema` in `lib/schemas.ts`, which must stay in sync with the Rust `AlertRule` struct in stellar-txwatch-core.

**Rule Triggered (`rule_triggered`)**
The rule type recorded on an alert after it fires. Stored on each alert payload and rendered as the rule badge in alert history. It holds the same value as the rule type that matched.

**Rule Name (`rule_name`)**
An optional, user-supplied label (up to 60 characters) for a rule. The core engine echoes it back on alert payloads. It is shown in tooltips as a prefix and does not change the rule type.

**Rule Template**
A saved set of rule settings that can be reused when creating rules for other contracts. Stored locally in the browser.

## Delivery Lifecycle

**Delivery Status (`delivery_status`)**
The current state of a webhook delivery for an alert: `delivered` (the endpoint accepted the POST), `retrying` (a delivery attempt failed and another will be made), or `failed` (no further attempts will be made).

**Retry Count (`delivery_retry_count`)**
How many times delivery of an alert has been retried after the first attempt.

**Suppression**
When a rule matches but no alert is created or delivered. Suppression is a decision made by the core engine, not by this dashboard. Dashboard copy should describe a suppressed match in the same terms the engine uses for its reason labels.

**Cooldown**
A minimum wait between alerts for the same contract. The dashboard reads the most recent alert time per contract (`getLastAlertTimes` in `lib/storage.ts`) to show when a contract last alerted.

**Idempotency Key**
An identifier that lets the receiving side recognise a repeated delivery of the same event and ignore it. Defined by the core engine; see the stellar-txwatch-core documentation.

**Batched Envelope**
A single delivery payload that carries more than one alert. Batching is defined by the core engine; the dashboard displays each alert in it individually.

**Cursor**
A position marker used to page through alerts or ledger data, so that the next request resumes where the last one stopped. Cursor semantics are described in the shared runbooks of the Stellar TxWatch projects.

## Storage & Network

**Storage Adapter**
The persistence interface in `lib/storageAdapter.ts` that pages and components use to read and write contracts and alerts. Methods are async so a backend-backed implementation can replace the browser implementation. An in-memory implementation is also provided in `lib/inMemoryStorageAdapter.ts`.

**Storage Version**
A number stored with the local data that records its schema version. The current version is set by `CURRENT_STORAGE_VERSION` in `lib/storage.ts`. When the stored version is older, migrations run in order (for example `migrateToV2`, `migrateToV3`) before the data is read.

**Encrypted Export Envelope**
The JSON wrapper produced when a data export is protected with a password. It holds the salt, IV, and ciphertext needed to decrypt the export. See `lib/exportStorage.ts`.

## Development Terms

**localStorage**
Browser-based storage used by TxWatch to persist contract registrations and settings locally when no backend API is available.

**Freighter**
A browser wallet extension for Stellar that enables users to sign transactions and connect to Stellar dApps. Required for contract registration in TxWatch.

**RPC (Remote Procedure Call)**
A protocol for calling functions on a remote server. Soroban RPC is used to simulate contract invocations and read contract storage.

**Ledger Entry**
A piece of data stored on the Stellar ledger, such as account balances, contract storage, or trust lines.

**Transaction Hash**
A unique identifier for a transaction on the Stellar network. Used to look up transaction details on Horizon or Stellar Expert.

## Related Projects

**stellar-txwatch-core**
The Rust backend engine that monitors Stellar transactions and fires webhooks when alert rules match.

**stellar-txwatch-contracts**
Soroban smart contracts used for testing and demonstration purposes within the TxWatch ecosystem.

**stellar-txwatch-web**
This repository — the Next.js web dashboard for registering contracts and managing alert rules.
