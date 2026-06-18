---
sidebar_position: 92
title: "Reference: glossary"
description: "Domain abbreviations and types used internally by the SDK, each linked to where it is defined in code."
---

# Reference: glossary

## 1. Why this page exists

A flat lookup of the domain terms and SDK types you will meet in the code, each
pointing at the file where it is defined. Terms are used consistently across
the course; this page fixes their canonical name.

## 2. Terms

- **anchor**: the root of a note commitment tree at a height; a spend proves
  membership against it. ([chapter 9](./09-notes-tree-checkpoints.md))
- **AccountUuid**: opaque 16-byte account id, stable only within one
  `Synchronizer`. `sdk-lib/.../model/AccountUuid.kt`.
  ([chapter 6](./06-keys-and-derivation.md))
- **birthday**: the height at which a wallet starts scanning; seeded from the
  nearest checkpoint. ([chapter 9](./09-notes-tree-checkpoints.md))
- **checkpoint**: bundled snapshot of chain + tree state at a height.
  `sdk-lib/.../internal/model/Checkpoint.kt`.
  ([chapter 9](./09-notes-tree-checkpoints.md))
- **compact block**: minimal per-block data for detection + witness update; the
  sync unit. `compact_formats.proto`.
  ([chapter 1](./01-light-client-lineage.md))
- **DCO**: Developer's Certificate of Origin; the sign-off contributing
  requires. `CONTRIBUTING.md`. ([chapter 3](./03-build-and-contribution-loop.md))
- **deshield / deshielding**: moving value from a shielded pool to transparent
  (the verb). "unshielded" is the adjective for transparent-state balance
  (`AccountBalance.unshielded`); never used as a verb.
  ([chapter 6](./06-keys-and-derivation.md))
- **JNI**: Java Native Interface; the Kotlin-to-Rust boundary in `backend-lib`.
  ([chapter 5](./05-jni-rust-boundary.md))
- **Jni\* type**: a `@Keep` carrier constructed across JNI by Rust, with
  shape-only validation. `backend-lib/.../internal/model/Jni*.kt`.
  ([chapter 4](./04-data-model.md))
- **lightwalletd**: the gRPC server serving compact blocks.
  ([chapter 7](./07-lightwalletd-grpc-client.md))
- **note**: a shielded payment (value + recipient + randomness), published as a
  commitment. ([chapter 1](./01-light-client-lineage.md))
- **nullifier**: value published when a note is spent; prevents double-spends.
  ([chapter 1](./01-light-client-lineage.md))
- **PCZT**: Partially Created Zcash Transaction; the external-signing
  interchange format. ([chapter 10](./10-transactions.md))
- **Proposal**: opaque output of the propose step; inputs selected and fee
  computed, nothing signed. ([chapter 10](./10-transactions.md))
- **SBS (Spend-before-Sync)**: scan-range reordering to surface recent
  spendable notes before full history is scanned.
  ([chapter 8](./08-sync-and-spend-before-sync.md))
- **share reveal nullifier**: deterministic 32-byte value preventing a vote
  share from being revealed twice.
  `backend-lib/src/main/rust/voting/share_tracking.rs`.
  ([chapter 12](./12-voting-subsystem.md))
- **UA (Unified Address)**: ZIP 316 address bundling per-pool receivers.
  ([chapter 6](./06-keys-and-derivation.md))
- **UFVK / UIVK**: Unified Full / Incoming Viewing Key; see but cannot spend.
  `sdk-lib/.../model/UnifiedFullViewingKey.kt`.
  ([chapter 6](./06-keys-and-derivation.md))
- **Unsafe type**: a decoded-but-unvalidated wire model from
  `lightwallet-client-lib`, suffixed `Unsafe`.
  ([chapter 4](./04-data-model.md))
- **USK (Unified Spending Key)**: full spend authority for an account.
  `sdk-lib/.../model/UnifiedSpendingKey.kt`.
  ([chapter 6](./06-keys-and-derivation.md))
- **witness**: the incremental authentication path for an unspent note in the
  commitment tree. ([chapter 9](./09-notes-tree-checkpoints.md))
- **Zatoshi**: atomic ZEC unit; $10^8$ zatoshi = 1 ZEC.
  `sdk-lib/.../model/Zatoshi.kt`. ([chapter 4](./04-data-model.md))
- **ZIP 32 / 316 / 317 / 321 / 325**: HD derivation / Unified
  addresses-keys / fees / payment URIs / account metadata keys.
  ([chapter 6](./06-keys-and-derivation.md),
  [chapter 10](./10-transactions.md))

## 3. Spec pointers

- [ZIPs](https://zips.z.cash) and the
  [Zcash Protocol Specification](https://zips.z.cash/protocol/protocol.pdf) for
  the protocol-level definitions; the per-term file links above for the SDK's
  representation.

## 4. Exercises

1. Pick three terms above and open the linked file; confirm the type or
   function named is at that path.
2. Find one term in the codebase used inconsistently with this glossary (e.g.
   "unshielded" as a verb) and note it as a potential doc/code fix.
