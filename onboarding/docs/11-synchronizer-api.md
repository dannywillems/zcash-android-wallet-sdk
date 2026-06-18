---
sidebar_position: 11
title: "The Synchronizer public API"
description: "The Synchronizer interface: lifecycle and construction, the status/progress/balance flows, and the send and PCZT operations consumers call."
---

# The Synchronizer public API

## 1. Why this chapter exists

`Synchronizer` is the public face of the SDK. Almost everything a consuming app
does goes through it, and almost every other subsystem in this course surfaces
here as a flow or a method. To change the public API, or to understand how the
internal machinery is exposed, start here. This chapter maps the interface: how
it is constructed, the reactive surface (flows), and the operations.

## 2. Definitions

**Definition 11.1 (the Synchronizer).** `Synchronizer` is an interface; the
implementation is `SdkSynchronizer`, which wraps a `CompactBlockProcessor`
([chapter 8](./08-sync-and-spend-before-sync.md)), an
`OutboundTransactionManager` ([chapter 10](./10-transactions.md)), and a
`LightWalletClient` ([chapter 7](./07-lightwalletd-grpc-client.md)). It is
created by a suspend factory and is `Closeable`:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt#L67-L79
```

**Definition 11.2 (the status machine).** The public `Status` enum is
`INITIALIZING`, `STOPPED`, `DISCONNECTED`, `SYNCING`, `SYNCED`. It is the
projection of the processor's internal `State`
([chapter 8](./08-sync-and-spend-before-sync.md)) onto a consumer-facing enum;
the doc comment enumerates the same download/validate/scan/delete/enhance
stages:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt#L752-L790
```

**Invariant 11.3 (reactive, not imperative, state).** Sync state, balances, and
network height are exposed as `Flow`/`StateFlow`, not as one-shot getters. A
consumer observes; it does not poll. Writing imperative balance getters would
fight the model and miss updates.

## 3. The code

### Construction and lifecycle

The synchronizer is built by `Synchronizer.new(...)`, a suspend factory that
wires the processor, client, and storage and returns a `CloseableSynchronizer`:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt#L847-L860
```

A `newBlocking` variant exists for Java callers (`Synchronizer.kt#L1029`), and
`erase` (`Synchronizer.kt` static) deletes a wallet's databases.

### The reactive surface

The flows are the heart of the API: `status`, `progress`, `walletBalances`,
`networkHeight`, `fullyScannedHeight`, `processorInfo`, `allTransactions`,
`exchangeRateUsd`. Balances are keyed by account:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt#L88-L121
```

### The spend operations

Propose and create are the two-step send ([chapter 10](./10-transactions.md)).
Propose:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt#L314-L319
```

Create (and the PCZT entry point that follows it):

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/Synchronizer.kt#L370-L392
```

The implementation delegates: `SdkSynchronizer` maps the processor `State` to
`Status`, exposes the processor's flows directly, and routes spends through its
`SdkBroadcaster`.

### Error handlers

Beyond flows, the synchronizer exposes settable handlers
(`onCriticalErrorHandler`, `onProcessorErrorHandler`, `onChainErrorHandler`,
...) so a consumer can decide whether to retry, ignore, or stop on each error
class. These mirror the processor's failure paths from
[chapter 8](./08-sync-and-spend-before-sync.md).

## 4. Failure modes

- **Not closing the synchronizer.** `SdkSynchronizer` holds a coroutine scope,
  a wallet client, and (optionally) a Tor runtime; failing to `close()` leaks
  them. The factory returns a `CloseableSynchronizer` for this reason. Caught
  by: instrumentation lifecycle tests in `sdk-lib/src/androidTest`.
- **Two synchronizers for one wallet.** The DB and the singleton tracking
  (`SynchronizerKey`) assume one live synchronizer per wallet/alias; a second
  one corrupts state. Caught by: `SdkSynchronizer.new` tracks instances; runtime
  guard.
- **Polling instead of observing.** Reading a `StateFlow.value` once and caching
  it (instead of collecting) misses sync updates and shows stale balances.
  Violates Invariant 11.3. Caught by: behavioural; review.
- **Acting on `Status.SYNCING` as if synced.** Balances during sync may be
  partial unless `areFundsSpendable` is true. Caught by: the
  `areFundsSpendable` flow exists precisely to gate this; audit-only.

## 5. Spec pointers

- [`docs/Consumers.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Consumers.md)
  and
  [`docs/Public APIs.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Public%20APIs.md):
  the consumer contract and the API-stability test procedure.
- [Kotlin coroutines `Flow`](https://kotlinlang.org/docs/flow.html) and
  [`StateFlow`](https://kotlinlang.org/docs/flow.html#stateflow-and-sharedflow):
  the reactive primitives the API is built on.

## 6. Exercises

1. **Answer in the code.** List the five `Synchronizer.Status` values and say
   which internal `CompactBlockProcessor.State` each maps from. (Answer:
   `INITIALIZING`/`STOPPED`/`DISCONNECTED`/`SYNCING`/`SYNCED`; mapping done in
   `SdkSynchronizer`'s `status` flow; enum at `Synchronizer.kt#L752`.)
2. **Answer in the code.** Why is `walletBalances` a
   `StateFlow<Map<AccountUuid, AccountBalance>?>` rather than a single
   `AccountBalance`? (Answer: a wallet can hold multiple accounts; balances are
   keyed by `AccountUuid`; `Synchronizer.kt#L121`.)
3. **Use the API.** In the demo app, collect `synchronizer.status` and
   `synchronizer.progress` and log each emission while a sync runs. Confirm you
   observe `INITIALIZING -> SYNCING -> SYNCED` and a monotonically increasing
   progress. This exercises Invariant 11.3 directly.

## 7. Further reading

- [The cheat sheet](./90-cheat-sheet.md) for the minimal "construct a
  synchronizer and send" sequence.
- The Zashi wallet
  ([Electric-Coin-Company/zashi-android](https://github.com/Electric-Coin-Company/zashi-android))
  as a full consumer of this API.
