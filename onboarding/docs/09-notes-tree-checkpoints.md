---
sidebar_position: 9
title: "Notes, the commitment tree, the wallet DB, and checkpoints"
description: "How the SDK discovers and tracks notes, where wallet state lives (zcash_client_sqlite), and how bundled checkpoints seed the starting tree state."
---

# Notes, the commitment tree, the wallet DB, and checkpoints

## 1. Why this chapter exists

The processor of [chapter 8](./08-sync-and-spend-before-sync.md) turns blocks
into wallet state, but that state (which notes exist, which are spent, what the
balances are, what the witnesses are) lives in a SQLite database owned by the
Rust core, not by Kotlin. To touch balance, rewind, or sync-seeding code you
need to know who owns that state and how a fresh wallet avoids scanning from
genesis. This chapter covers the note/nullifier model as the SDK sees it, the
ownership boundary for the wallet DB, and the checkpoint mechanism.

## 2. Definitions

**Definition 9.1 (note commitment tree).** Per shielded pool there is an
append-only Merkle tree of note commitments. The root at a height is the
_anchor_. A spend proves, in zero knowledge, that its note's commitment is in
the tree at some anchor. The wallet keeps an incremental _witness_ (auth path)
per unspent note and updates it as commitments are appended. The tree, the
witnesses, and the nullifier set all live in the wallet DB.

**Definition 9.2 (wallet DB ownership).** The wallet database is managed by the
Rust crate `zcash_client_sqlite`. Kotlin never reads or writes the shielded
state tables directly; it calls the typed backend, which calls JNI, which calls
`zcash_client_sqlite`. The SDK's job is to feed the core blocks and to read
back summaries (balances, scanned height, suggested ranges):

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/TypesafeBackend.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/TypesafeBackend.kt#L240-L278
```

**Definition 9.3 (checkpoint).** A _checkpoint_ is a snapshot of the chain at a
height: the block hash, time, and the serialized commitment-tree frontier(s)
needed to resume witness construction from that height instead of from genesis.
The SDK type:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/model/Checkpoint.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/model/Checkpoint.kt#L14-L27
```

**Invariant 9.4 (a wallet starts at its birthday, not genesis).** A new wallet
declares a _birthday_ height; the SDK loads the nearest checkpoint at or below
it and uses its tree state as the starting frontier, so sync only scans from
the birthday forward. Choosing a birthday earlier than the seed's first use is
safe (just slower); later is unsafe (misses funds).

## 3. The code

### Checkpoints are bundled assets

Checkpoints ship as JSON under
`sdk-lib/src/main/assets/co.electriccoin.zcash/checkpoint/{mainnet,testnet}`,
one file per height. A checkpoint at Sapling activation (mainnet 419200) has an
empty Sapling frontier and no Orchard tree yet:

```json reference title="sdk-lib/src/main/assets/co.electriccoin.zcash/checkpoint/mainnet/419200.json"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/assets/co.electriccoin.zcash/checkpoint/mainnet/419200.json
```

`CheckpointTool.loadNearest` selects the checkpoint to seed a given birthday:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/tool/CheckpointTool.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/tool/CheckpointTool.kt#L36-L44
```

The asset directory is chosen by network:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/tool/CheckpointTool.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/tool/CheckpointTool.kt#L85-L86
```

A `Checkpoint` converts to a `TreeState` (the Rust-facing seed) via
`treeState()`, which the processor feeds to the core when initialising or
rewinding.

### Convention for adding checkpoints

Per [`docs/Architecture.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Architecture.md#L57-L74),
new checkpoints are added in increments of 2,500 blocks (mainnet) or 10,000
(testnet), plus the two special activation checkpoints (Sapling: mainnet
419,200 / testnet 280,000; Orchard: mainnet 1,687,104 / testnet 1,842,420),
which do not follow the round-number rule. They are generated with the
[Checkmate](https://github.com/zcash-hackworks/checkmate) tool.

### Subtree roots and the tree, restated

Under Spend-before-Sync the processor stores subtree roots
(`putSubtreeRoots`, [chapter 8](./08-sync-and-spend-before-sync.md)) so the core
can build correct witnesses for a recent range without the full lower history.
The checkpoint provides the frontier at the birthday; the subtree roots provide
the structure above it. Both feed the same `zcash_client_sqlite` tree.

## 4. Failure modes

- **Wrong birthday.** A birthday after the seed's first transaction makes the
  wallet miss notes (they were created below the seeded frontier). Caught by:
  no automated test in this workspace; caught by user-reported missing funds.
  Mitigation: choose the nearest checkpoint at or below the true birthday.
- **Stale checkpoints.** Checkpoints that are too old force long scans for new
  wallets. Not a correctness bug. Caught by: sync benchmarks; maintained by
  periodic Checkmate updates.
- **A malformed checkpoint JSON.** `CheckpointTool` skips malformed files with
  a fallback; a wrong-but-valid tree string would corrupt witness construction.
  Caught by: `sdk-lib` tests on checkpoint parsing; a wrong tree value is
  audit-only.
- **Editing the wallet DB tables from Kotlin.** There is no supported path; all
  shielded state changes go through the Rust core. Bypassing it desynchronises
  the tree from the nullifier set. Caught by: there is no Kotlin API to do this;
  design boundary.

## 5. Spec pointers

- [Zcash Protocol Specification](https://zips.z.cash/protocol/protocol.pdf)
  section 3.8 (note commitment trees) and section 4 (per-pool spend/output):
  the tree and nullifier definitions.
- `zcash_client_sqlite` and `zcash_client_backend` in
  [librustzcash](https://github.com/zcash/librustzcash): the crates that own
  the wallet DB schema, the trees, and the witness logic.
- [Checkmate](https://github.com/zcash-hackworks/checkmate): the checkpoint
  generator.
- [`docs/Architecture.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Architecture.md#L57-L74):
  the checkpoint conventions.

## 6. Exercises

1. **Answer in the code.** What five fields does a `Checkpoint` carry, and
   which method turns it into the Rust-facing `TreeState`? (Answer: `height`,
   `hash`, `epochSeconds`, `saplingTree`, `orchardTree`; `treeState()`, at
   `Checkpoint.kt#L14-L27`.)
2. **Answer in the code.** Why does the mainnet 419,200 checkpoint have an empty
   Sapling tree and no Orchard tree? (Answer: 419,200 is Sapling activation, so
   the Sapling tree is empty and Orchard does not yet exist; see the JSON and
   `docs/Architecture.md#L65-L72`.)
3. **Add a checkpoint (dry run).** Pick a mainnet height that is a multiple of
   2,500 above the newest bundled checkpoint, and describe (or, with Checkmate,
   generate) the JSON file you would add and where it goes. Confirm
   `CheckpointTool.loadNearest` would select it for a birthday just above that
   height by reading `CheckpointTool.kt#L36-L44`.

## 7. Further reading

- [Chapter 10](./10-transactions.md): how an anchor and a witness become a
  spend proof inside `createProposedTransactions`.
