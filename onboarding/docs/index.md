---
sidebar_position: 0
slug: /
title: "Home: how to read this course"
description: "Code-anchored onboarding course for contributing to the Zcash Android Wallet SDK: scope, notation, threat model."
---

# Zcash Android Wallet SDK: a contributor's course

This course is written for one outcome: you read it and start opening pull
requests against
[`zcash/zcash-android-wallet-sdk`](https://github.com/zcash/zcash-android-wallet-sdk)
within days. Every chapter points at a specific file and line range in the
repository, states the math or protocol rule before the code, and ends with
exercises that make you touch the code.

:::warning Auto-generated, not authoritative

This site is automatically generated using Claude Code. Errors may have been
introduced. **This site is not authoritative documentation or explanation of
the Zcash protocol.** The only authoritative material is what is published by
the Zcash-related organisations that maintain the protocol and its reference
implementations, in particular:

- The [Zcash Protocol Specification](https://zips.z.cash/protocol/protocol.pdf).
- The [Zcash Improvement Proposals (ZIPs)](https://zips.z.cash).
- The source of the SDK itself in
  [`zcash/zcash-android-wallet-sdk`](https://github.com/zcash/zcash-android-wallet-sdk)
  and the Rust crates it consumes in
  [`zcash/librustzcash`](https://github.com/zcash/librustzcash).
- The
  [wallet threat model](https://zcash.readthedocs.io/en/latest/rtd_pages/wallet_threat_model.html).

When this course and the source disagree, the source is correct. Found an
error? Open an issue or PR against the `onboarding` branch on the fork.

:::

## What this SDK is

The Zcash Android Wallet SDK is a Kotlin library that lets an Android app hold
Zcash, sync the shielded chain as a light client, and send and receive
shielded transactions. It is the SDK behind the
[Zashi wallet](https://github.com/Electric-Coin-Company/zashi-android). It is a
**light-client wallet**: it never runs a full node. It talks to a
[lightwalletd](https://github.com/zcash/lightwalletd) server over gRPC, pulls
_compact blocks_, and does all the privacy-sensitive work (trial decryption,
witness construction, proving, signing) on the device.

The cryptography is not implemented here. It lives in the Rust crates of
[librustzcash](https://github.com/zcash/librustzcash) (and `orchard`,
`sapling-crypto`, `zcash_voting`), which this repository pulls in through a
single Rust crate (`backend-lib`) exposed to Kotlin over JNI. This course
explains the SDK's own logic and the boundary it draws around that
cryptography; it defers the proof-system internals to the librustzcash,
`orchard`, and `sapling-crypto` courses.

## Pinned commit

Every source embed in this course resolves against commit
[`0b917f2e`](https://github.com/zcash/zcash-android-wallet-sdk/tree/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985)
of the upstream repository (the `main` HEAD when the course was built). The
released library version at that commit is `2.5.1`. The reasoning behind
pinning to `main` rather than the release tag is in
[the discovery notes](https://github.com/dannywillems/zcash-android-wallet-sdk/blob/onboarding/onboarding/discovery.md)
on the course's `onboarding` branch.

## How to read it

Read [chapter 1](./01-light-client-lineage.md) for the protocol context, then
keep [chapter 2 (the module map)](./02-module-map.md) and
[chapter 3 (build and contribution loop)](./03-build-and-contribution-loop.md)
open in another tab: those are the two you will return to daily. The domain
chapters that follow can be read in order or jumped into by subsystem. The
reference pages at the end
([cheat sheet](./90-cheat-sheet.md),
[PR checklist](./91-pr-checklist.md),
[glossary](./92-glossary.md),
[hot files](./93-hot-files.md))
are lookups, not prose.

## Notation

This course uses a small fixed notation for the cryptographic and protocol
objects that the SDK manipulates. The heavy machinery is defined in the
librustzcash courses; here we fix only what the SDK code itself touches.

- $\mathbb{F}_p$: a prime field. For the Orchard / Pallas curve the scalar
  field is $\mathbb{F}_{r_P}$; for Sapling / Jubjub it is $\mathbb{F}_{r_J}$.
- $\mathsf{seed} \in \{0,1\}^{8\ell}$: a BIP-39 seed, $\ell$ bytes
  ($32 \le \ell \le 252$ per ZIP 32; the SDK uses 64-byte seeds from a 24-word
  mnemonic).
- $\mathsf{usk}$, $\mathsf{ufvk}$, $\mathsf{uivk}$: a Unified Spending Key,
  Unified Full Viewing Key, Unified Incoming Viewing Key (ZIP 316).
- $\mathsf{cm}$: a note commitment; $\mathsf{nf}$: a nullifier.
- $\mathsf{anchor}$: the root of a note commitment tree at some height; a
  transaction proves membership against an anchor.
- $a \mathbin{\|} b$: byte-string concatenation.
- $[k]P$: scalar multiplication of curve point $P$ by scalar $k$.
- 1 ZEC $= 10^8$ zatoshi; the SDK's atomic unit is the
  [`Zatoshi`](./06-keys-and-derivation.md).

## Threat model

A light-client wallet trusts the device and the user's seed, but it does
**not** trust the lightwalletd server it talks to, and it must survive a
hostile or buggy network. The table below is the map every contributor should
carry: each row is an adversary capability, the goal the SDK aims to preserve,
where the defence lives in this workspace, and the test that catches a
regression. Read it against the
[wallet threat model](https://zcash.readthedocs.io/en/latest/rtd_pages/wallet_threat_model.html),
which is authoritative.

The rows split into three groups: defended by the protocol / Rust core (the
SDK relies on librustzcash), defended by SDK logic, and out of scope (the SDK
does not claim to defend).

### Defended by the protocol / Rust core

| Adversary capability | Goal | Defence in workspace | Regression test |
|---|---|---|---|
| Server forges a compact block with fake outputs to credit the wallet | No note is accepted unless it decrypts to the wallet and commits correctly | Trial decryption + commitment-tree checks happen in Rust `scanBlocks` (librustzcash `zcash_client_backend`), called via [`TypesafeBackend.scanBlocks`](./08-sync-and-spend-before-sync.md) | librustzcash test suite (not re-tested here) |
| Server tries to make the wallet double-spend or accept a spent note | Each note spent at most once | Nullifier set tracked by `zcash_client_sqlite` in the wallet DB | librustzcash; SDK exercises via instrumentation sync tests |
| Reconstruct the seed from a viewing key | UFVK / UIVK never reveal spend authority | ZIP 32 hardened derivation in Rust; viewing keys are not secret | librustzcash `zip32` tests |

### Defended by SDK logic

| Adversary capability | Goal | Defence in workspace | Regression test |
|---|---|---|---|
| Server serves a chain that does not connect (reorg, split, withholding) | Detect discontinuity and rewind to a safe height | [`CompactBlockProcessor`](./08-sync-and-spend-before-sync.md) continuity check + `handleChainError` + checkpoints | Caught by: `cash.z.ecc.android.sdk` instrumentation sync tests (`darkside-test-lib`); no plain unit test |
| Server returns malformed gRPC payloads | Never crash; surface a typed failure | `*Unsafe` wire models + [`Response.Failure`](./07-lightwalletd-grpc-client.md) + `GrpcStatusResolver` | Caught by: `lightwallet-client-lib` unit tests |
| Rust panics or returns malformed JNI objects | Convert to a JVM exception, never UB; validate shapes | `catch_unwind` in Rust + `Jni*` `init {}` validation + typesafe wrappers ([chapter 5](./05-jni-rust-boundary.md)) | Caught by: `JniVotingModelsTest`, `TypesafeVotingBackendImplTest` |
| Bad user input (invalid address, over-max amount) | Reject before building a transaction | `Zatoshi` bounds, `isValid*Addr` checks, ZIP-321 URI parsing ([chapter 10](./10-transactions.md)) | Caught by: `sdk-lib` unit tests on model types |

### Out of scope

| Adversary capability | Status |
|---|---|
| Recover secrets from device RAM (cold boot, core dump, heap spray) | Rust side wraps secrets in `secrecy::SecretVec` (zeroized on drop); the Kotlin side keeps seed and spending-key bytes in `FirstClassByteArray` with **no zeroization** (JVM limitation). Defence-in-depth gap, audit-only. See [chapter 6](./06-keys-and-derivation.md). |
| Server correlates IP / timing to deanonymise the wallet | Partially mitigated by optional Tor in `zcash_client_backend`; not a guarantee. Out of scope for the SDK proper. |
| Malicious dependency / supply chain | Mitigated by Gradle dependency locking + checksum verification ([chapter 13](./13-dependencies-and-build-integrity.md)); not a cryptographic guarantee. |

## Conventions

- Prose claims are anchored to a file and line range, or marked as opinion.
- Source embeds are live: they are fetched from GitHub at build time at the
  pinned commit, so they cannot drift from the code silently.
- ASCII only; math is KaTeX; diagrams are Mermaid.
