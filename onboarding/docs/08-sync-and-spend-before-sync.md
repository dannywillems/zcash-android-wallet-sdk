---
sidebar_position: 8
title: "Compact block sync and Spend-before-Sync"
description: "CompactBlockProcessor: the sync state machine, the download-scan-delete-enhance pipeline, and the Spend-before-Sync scan-range ordering."
---

# Compact block sync and Spend-before-Sync

## 1. Why this chapter exists

`CompactBlockProcessor` is the engine of the SDK: it drives the loop that turns
a stream of compact blocks into a spendable balance, handles reorgs, and
implements Spend-before-Sync. It is also one of the hot files
([the SdkSynchronizer that wraps it changes often](./93-hot-files.md)). To
contribute to sync correctness you must understand its state machine and the
order in which it does work. This chapter walks both. The vocabulary
(compact block, witness, anchor, SBS) is from
[chapter 1](./01-light-client-lineage.md).

## 2. Definitions

**Definition 8.1 (processor state).** The processor is a state machine over a
sealed `State`: `Initializing`, `Syncing`, `Synced(syncedRange)`,
`Disconnected`, `Stopped`. The `Syncing` state has four internal stages
(download, scan, delete, enhance), documented in the source itself:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt#L2771-L2829
```

**Definition 8.2 (the four stages).**

1. **Download**: fetch compact blocks for a range via `GetBlockRange`
   ([chapter 7](./07-lightwalletd-grpc-client.md)) and persist them.
2. **Scan**: hand blocks to the Rust core, which trial-decrypts outputs,
   updates witnesses, and checks chain continuity (each block links to its
   predecessor); a break signals a reorg.
3. **Delete**: remove the persisted block files once scanned.
4. **Enhance**: for discovered transactions, fetch the extra data (memos,
   recipient addresses) the compact form omitted.

**Definition 8.3 (scan range and priority).** A _scan range_ is a contiguous
height interval the Rust core suggests scanning, tagged with a priority. Under
Spend-before-Sync the core returns ranges so that a region near the chain tip
is marked `Verify` / high priority and scanned first, so recent spendable notes
appear before the full history is processed (Definition 1.8).

**Invariant 8.4 (continuity before balance).** A note is only counted as
spendable after its block is scanned and its witness is valid. The processor
must never report a balance derived from an unscanned or discontinuous range;
on a continuity break it rewinds (`handleChainError` -> `rewindToHeight`)
before continuing.

## 3. The code

### The main loop

`start()` is the long-running loop: initialise, prepare SBS, process ranges,
handle errors with bounded retries, and update the published state:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt#L271-L300
```

### Spend-before-Sync ordering

`processNewBlocksInSbSOrder` fetches the chain tip, updates the wallet's view of
it, asks the Rust core for suggested scan ranges, verifies the priority range
first, then processes the rest in order, handling reorg/rewind on a continuity
error:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt#L535-L560
```

The subtree roots that make out-of-order witness construction possible are
fetched and stored here (the `GetSubtreeRoots` path of
[chapter 7](./07-lightwalletd-grpc-client.md)):

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt#L1333-L1360
```

### Asking the Rust core what to scan

The processor does not decide scan order itself; it asks the Rust core, which
owns the tree state and the priority logic:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt#L1544-L1562
```

### The per-range pipeline

`runSyncingAndEnhancingOnRange` is the `Flow` that executes
download -> scan -> delete -> enhance for one range, emitting progress and
surfacing a `ContinuityError` if scanning detects a reorg:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt#L1628-L1650
```

### What the processor publishes

`ProcessorInfo` is the snapshot the `Synchronizer` exposes
([chapter 11](./11-synchronizer-api.md)): network height, the overall sync
range, and the first height still needing enhancement.

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/block/processor/CompactBlockProcessor.kt#L2842-L2846
```

## 4. Failure modes

- **Reporting balance from an unscanned range.** Violating Invariant 8.4 (e.g.
  reading a height before its range is scanned) shows spendable funds that
  cannot actually be spent. Caught by: `darkside-test-lib` reorg/staged-block
  integration tests; no plain unit test reproduces a reorg.
- **Mishandling a continuity error.** Treating a `ContinuityError` as a generic
  failure instead of triggering rewind corrupts the wallet's tree state. The
  loop must route it to `handleChainError` -> rewind. Caught by:
  `darkside-test-lib`.
- **Unbounded retry on a fatal error.** The loop tracks consecutive errors and
  fails after a bound (`RETRIES`); removing that bound spins forever on a
  permanent failure. Caught by: no automated test in this workspace; audit /
  review.
- **Scanning in the wrong order under SBS.** Ignoring the suggested priority
  and scanning linearly defeats Spend-before-Sync (correct, but slow to first
  spendable balance). Caught by: behavioural, observed via sync benchmarks
  (`demo-app-benchmark-test`).

## 5. Spec pointers

- [Zcash Protocol Specification](https://zips.z.cash/protocol/protocol.pdf)
  section 4 and the note-commitment-tree treatment: why witnesses must track
  every appended commitment and why continuity matters.
- [ZIP 307: Light Client Protocol](https://zips.z.cash/zip-0307): the sync
  model.
- `zcash_client_backend` in [librustzcash](https://github.com/zcash/librustzcash):
  the crate that actually suggests scan ranges, scans, and owns the SBS logic
  the processor orchestrates.
- The SDK README's
  [Spend-before-Sync note](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/README.md#L56-L60).

## 6. Exercises

1. **Answer in the code.** List the five `State` subtypes and say which two
   carry the `ISyncing` marker interface. (Answer: `Initializing`, `Syncing`,
   `Synced`, `Disconnected`, `Stopped`; `Syncing` and `Synced` are `ISyncing`,
   per `CompactBlockProcessor.kt#L2771-L2829`.)
2. **Answer in the code.** In which function does the processor fetch and store
   subtree roots, and which Rust-backed call stores them? (Answer:
   `getSubtreeRoots` at `CompactBlockProcessor.kt#L1333`; it calls
   `putSubtreeRoots` / `putSaplingSubtreeRoots` on the typesafe backend.)
3. **Modify and observe.** In a local build, add a `Twig`/log line at the start
   of `processNewBlocksInSbSOrder` printing the suggested scan ranges and their
   priorities, run the demo app against a server, and read logcat to watch the
   priority range scanned before the rest. Remove the log before committing.
   This makes the SBS ordering concrete.

## 7. Further reading

- [Chapter 9](./09-notes-tree-checkpoints.md): the commitment tree, nullifiers,
  the wallet DB, and how checkpoints seed the starting tree state.
- [Chapter 11](./11-synchronizer-api.md): how the processor's state and progress
  flows surface on the public `Synchronizer`.
