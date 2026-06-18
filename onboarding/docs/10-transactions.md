---
sidebar_position: 10
title: "Transactions: propose, create, submit, and PCZT"
description: "The outbound transaction pipeline: ZIP-317 fee proposal, proving and signing with the USK, broadcast, and the PCZT path for external signers."
---

# Transactions: propose, create, submit, and PCZT

## 1. Why this chapter exists

Spending is a three-step pipeline (propose, create, submit) with a fourth path
(PCZT) for hardware or multi-party signers. Each step crosses into the Rust
core for the parts that must be: fee selection, input selection, proving, and
signing. To add a send feature or change fee handling you must know what each
step produces and where the spend authority enters. This chapter walks the
pipeline from `Synchronizer.proposeTransfer` to a broadcast transaction.

## 2. Definitions

**Definition 10.1 (the pipeline).** For a spend:

1. **Propose**: given an account, recipient, amount, and memo, the core selects
   inputs and computes a fee (ZIP 317), returning an opaque `Proposal`. No
   spend authority is needed; nothing is signed.
2. **Create**: given the `Proposal` and the account's `UnifiedSpendingKey`, the
   core builds the transaction(s): generates the zero-knowledge proofs, signs,
   and returns encoded transaction bytes. This is where the USK is used and
   where the expensive proving happens.
3. **Submit**: the encoded transaction is sent to lightwalletd via
   `SendTransaction` ([chapter 7](./07-lightwalletd-grpc-client.md)).

**Definition 10.2 (PCZT).** A _Partially Created Zcash Transaction_ is the
interchange format for splitting create across parties: build an unsigned,
unproven PCZT from a proposal; redact it for a role; add proofs; add signatures
(possibly on a separate device); then extract the final transaction. The SDK
exposes each step so a hardware wallet or co-signer can hold the spend
authority instead of the SDK.

**Definition 10.3 (ZIP-317 fee).** The fee is not user-chosen; it is a function
of the transaction's logical actions under ZIP 317, computed by the core during
propose. The SDK surfaces the resulting fee on the `Proposal`; it does not
recompute it.

## 3. The code

### The encoder interface

`TransactionEncoder` is the SDK-internal abstraction over the Rust core for the
whole pipeline. Propose:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/transaction/TransactionEncoder.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/transaction/TransactionEncoder.kt#L44-L49
```

Create (this is the call that takes the `UnifiedSpendingKey`):

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/transaction/TransactionEncoder.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/transaction/TransactionEncoder.kt#L92-L111
```

### The manager and the broadcaster

`OutboundTransactionManager` is the orchestration layer; its `proposeTransfer`
and `proposeShielding` produce proposals:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/transaction/OutboundTransactionManager.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/transaction/OutboundTransactionManager.kt#L42-L72
```

`SdkBroadcaster` ties create to submit. `createAndSubmitProposedTransactions`
is the legacy one-shot path returning a `Flow<TransactionSubmitResult>`:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/transaction/SdkBroadcaster.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/internal/transaction/SdkBroadcaster.kt#L23-L65
```

### The proving happens in Rust

The create step's heavy lifting (proof generation, signing) is the Rust export
`createProposedTransactions`, which takes the proposal bytes, the USK bytes, and
the spend/output proving-parameter paths, and returns an array of raw
transactions:

```rust reference title="backend-lib/src/main/rust/lib.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/lib.rs#L2310-L2330
```

The proposal itself is built by the Rust `proposeTransfer` export, which wraps
`zcash_client_backend`'s `propose_transfer` and the ZIP-317 fee rule:

```rust reference title="backend-lib/src/main/rust/lib.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/lib.rs#L2113-L2133
```

### The PCZT path

For external signing, `createPcztFromProposal` -> `redactPcztForSigner` ->
`addProofsToPczt` -> (sign elsewhere) -> `extractAndStoreTxFromPczt`. The SDK
splits proving from signing so the USK can live on another device. The encoder
declares each step (see `TransactionEncoder.kt#L97-L111` above). The
[`Synchronizer`](./11-synchronizer-api.md) exposes the whole PCZT sequence.

## 4. Failure modes

- **Reusing a proposal after the chain moved.** A `Proposal` selects specific
  notes; if those notes are spent or the anchor moves before create, the build
  fails. Treat a proposal as short-lived. Caught by: the core rejects a stale
  proposal at create; surfaces as a `RuntimeException`
  ([chapter 5](./05-jni-rust-boundary.md)) wrapped by the manager.
- **Holding the USK longer than needed.** The USK enters only at create; it
  should not be retained. The PCZT path exists precisely so the SDK can avoid
  holding it. Caught by: design; audit-only (see the memory-residue gap,
  [chapter 6](./06-keys-and-derivation.md)).
- **Assuming submit means confirmed.** `submit` returns a
  `TransactionSubmitResult`; a `Success` means the server accepted the bytes,
  not that the transaction is mined. Mined status comes later via sync and
  `setTransactionStatus`. Caught by: `SdkBroadcasterTest`
  (`sdk-lib/src/test/.../SdkBroadcasterTest.kt`).
- **Recomputing the fee in Kotlin.** The fee is the core's (ZIP 317); a
  hand-rolled fee in Kotlin will diverge and produce invalid transactions.
  Caught by: the core rejects mis-fee'd transactions; no Kotlin unit test.

## 5. Spec pointers

- [ZIP 317: Proportional transfer fee mechanism](https://zips.z.cash/zip-0317):
  the fee rule the proposal step applies.
- [ZIP 321: Payment Request URIs](https://zips.z.cash/zip-0321): parsed by
  `proposeTransferFromUri`.
- [PCZT (ZIP draft / `pczt` crate)](https://github.com/zcash/librustzcash/tree/main/pczt):
  the partially-created transaction format of Definition 10.2.
- `zcash_client_backend::wallet` in
  [librustzcash](https://github.com/zcash/librustzcash): `propose_transfer` and
  the create/prove/sign logic the JNI exports wrap.

## 6. Exercises

1. **Answer in the code.** Which pipeline step takes the
   `UnifiedSpendingKey`, and which does not? (Answer: create
   (`createProposedTransactions`) takes it; propose
   (`proposeTransfer`) does not. See `TransactionEncoder.kt#L44-L49` vs
   `#L92-L95`.)
2. **Answer in the code.** Name the four PCZT steps in order and the encoder
   method for each. (Answer: `createPcztFromProposal`, `redactPcztForSigner`/
   `addProofsToPczt`, external signing, `extractAndStoreTxFromPczt`; see
   `TransactionEncoder.kt#L97-L111`.)
3. **Modify and test.** Read `SdkBroadcasterTest`
   (`sdk-lib/src/test/java/.../transaction/SdkBroadcasterTest.kt`). Add a test
   asserting that a submit returning a server error yields a `Failure`-typed
   `TransactionSubmitResult` rather than throwing. Run
   `./gradlew :sdk-lib:test`.

## 7. Further reading

- [Chapter 11](./11-synchronizer-api.md): the public `Synchronizer` methods
  (`proposeTransfer`, `createProposedTransactions`, the PCZT sequence) that
  front this pipeline.
- The `orchard` / `sapling-crypto` courses for what proving actually computes.
