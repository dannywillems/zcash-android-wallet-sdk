---
sidebar_position: 6
title: "Keys, addresses, and ZIP 32 derivation"
description: "From seed to Unified Spending Key to address: the DerivationTool, the ZIP 32 / ZIP 316 hierarchy, the secret types, and the memory-residue gap."
---

# Keys, addresses, and ZIP 32 derivation

## 1. Why this chapter exists

Everything a wallet can do follows from one secret, the seed, through a fixed
derivation hierarchy. To touch account creation, address generation, or
key-handling code you must know what each key type is, what it can and cannot
do, and where the secrets live in memory. This chapter maps the seed-to-address
path through `DerivationTool`, fixes the ZIP 32 / ZIP 316 vocabulary, and is
honest about the one place the SDK does not protect secrets.

## 2. Definitions

**Definition 6.1 (seed).** A BIP-39 mnemonic of `SEED_PHRASE_SIZE = 24` words,
expanded to a 64-byte seed. The mnemonic is wrapped in `SeedPhrase`, whose
`toString` is overridden to never print the words:

```kotlin reference title="sdk-incubator-lib/src/main/java/cash/z/ecc/android/sdk/model/SeedPhrase.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-incubator-lib/src/main/java/cash/z/ecc/android/sdk/model/SeedPhrase.kt#L9-L31
```

**Definition 6.2 (ZIP 32 account index).** Accounts are derived at the ZIP 32
path $m / 32' / \mathsf{coin}' / \mathsf{account}'$, where $\mathsf{coin}'$ is
network-dependent and $\mathsf{account} \in \{0, \dots, 2^{32}-1\}$. The SDK
types the index and enforces the $\mathrm{u32}$ range:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/model/Zip32AccountIndex.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/model/Zip32AccountIndex.kt#L11-L23
```

**Definition 6.3 (the key hierarchy, ZIP 316).** From a seed and an account
index the SDK derives:

- $\mathsf{usk}$, the **Unified Spending Key**: full spend authority for the
  account; the secret of secrets. It is an opaque binary encoding, not for
  backup (the seed is the backup).
- $\mathsf{ufvk}$, the **Unified Full Viewing Key**: derivable from
  $\mathsf{usk}$; sees all of the account's transactions but cannot spend. A
  Bech32m string. Not secret in the spend sense, but privacy-sensitive.
- $\mathsf{uivk}$, the **Unified Incoming Viewing Key**: sees incoming notes
  only.
- a Unified **Address**, derivable from $\mathsf{ufvk}$, which bundles
  per-pool receivers (transparent / Sapling / Orchard).

**Lemma 6.4 (viewing keys do not leak spend authority).** Given $\mathsf{ufvk}$
it is infeasible to recover $\mathsf{usk}$ or the seed. This follows from the
hardened ZIP 32 derivation (each step mixes in the parent's private key through
a PRF), so a viewing key is a one-way image of the spending key. Proof: ZIP 32,
"Child key derivation", hardened case; the security reduces to the PRF security
of the BLAKE2b-based derivation. The SDK relies on this; it does not re-derive
it. (See [ZIP 32](https://zips.z.cash/zip-0032).)

## 3. The code

### The public derivation surface

`DerivationTool` is the public entry point. The core call is
`deriveUnifiedSpendingKey(seed, network, accountIndex)`:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/tool/DerivationTool.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/tool/DerivationTool.kt#L52-L70
```

It is implemented by `TypesafeDerivationToolImpl`, which delegates to the
lower-level `Derivation` interface, which is implemented by
`RustDerivationTool`. The actual work is a native call; the seed and account
index reduce to primitives at the JNI boundary
([chapter 5](./05-jni-rust-boundary.md)):

```kotlin reference title="backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/RustDerivationTool.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/RustDerivationTool.kt#L90-L94
```

### The Unified Spending Key type

The USK wraps its bytes, validates the encoding through Rust at construction,
and refuses to print itself:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/model/UnifiedSpendingKey.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/model/UnifiedSpendingKey.kt#L15-L60
```

**Reasoning.** The USK is constructed privately and validated via
`RustBackend.validateUnifiedSpendingKey` in `new`, so a malformed key cannot
exist as a typed value. `toString` returns `UnifiedSpendingKey(bytes=***)` so
the key cannot leak through a log line. `copyBytes()` returns a defensive copy;
the caller owns scrubbing it.

**Security.** Possession of the USK is possession of the funds. It is passed to
`createProposedTransactions` to sign and prove ([chapter 10](./10-transactions.md))
and must never be persisted in plaintext; the seed is the recovery artifact,
guarded by ZIP 32 (Lemma 6.4).

### Account metadata keys (ZIP 325)

A separate hardened key for deriving private metadata keys, also secret, also
non-printing:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/model/AccountMetadataKey.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/model/AccountMetadataKey.kt#L9-L31
```

### The memory-residue gap

On the Rust side, the seed becomes a `secrecy::SecretVec` and is zeroized on
drop ([chapter 5](./05-jni-rust-boundary.md)). On the Kotlin side there is no
equivalent: `SeedPhrase`, `UnifiedSpendingKey`, and `AccountMetadataKey` hold
their bytes in `FirstClassByteArray`, which the JVM garbage-collects without
scrubbing, and `SeedPhrase.toByteArray()` returns an unmanaged `ByteArray`. The
`toString` overrides prevent accidental logging, but they do not address
in-memory residue (a heap dump or swap could still surface the bytes). This is
a real defence-in-depth gap inherent to the JVM, and it is the out-of-scope row
in the homepage threat model. It is not a logic bug; do not "fix" it by adding
a `require` or by re-allocating, which only spreads more copies.

## 4. Failure modes

- **Persisting the USK instead of the seed.** The USK is not a backup artifact;
  it embeds only the keys derivable at creation time. Persist the encrypted
  seed and re-derive. No automated test; design rule. Caught by: review.
- **Logging a key.** Any `String` interpolation of a raw key bytes array leaks
  it. The typed wrappers override `toString` to `***`; bypassing them (e.g.
  logging `copyBytes()`) reintroduces the leak. Caught by: `sdk-lib` unit tests
  assert the `toString` redaction; logging raw bytes is audit-only.
- **Mixing networks.** The same seed and account index derive different keys on
  mainnet vs testnet (Definition 6.2, $\mathsf{coin}'$ differs). Deriving with
  the wrong `ZcashNetwork` silently yields keys for the wrong chain. Caught by:
  no automated test in this workspace; caught by integration against the right
  network.
- **Assuming `AccountUuid` is stable across restores.** The `AccountUuid` is
  stable only within one `Synchronizer` instance; it changes when the wallet DB
  is recreated. Use `seedFingerprint` + `Zip32AccountIndex` for cross-restore
  identity. Caught by: documented in `Account.kt`; audit-only.

## 5. Spec pointers

- [ZIP 32: Shielded HD wallets](https://zips.z.cash/zip-0032): the derivation
  hierarchy of Definition 6.2 and the hardened-derivation property of Lemma 6.4.
- [ZIP 316: Unified Addresses and Viewing Keys](https://zips.z.cash/zip-0316):
  the definitions of $\mathsf{usk}$, $\mathsf{ufvk}$, $\mathsf{uivk}$, and the
  unified address receiver-bundling.
- [ZIP 325: Account Metadata Keys](https://zips.z.cash/zip-0325): the metadata
  key of `AccountMetadataKey`.
- [BIP 39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki): the
  24-word mnemonic of Definition 6.1.

## 6. Exercises

1. **Answer in the code.** Which function validates a USK encoding, and at
   which point in `UnifiedSpendingKey`'s lifecycle is it called? (Answer:
   `RustBackend.validateUnifiedSpendingKey`, inside `UnifiedSpendingKey.new` at
   `UnifiedSpendingKey.kt#L51`.)
2. **Answer in the code.** State the exact ZIP 32 range `Zip32AccountIndex`
   enforces and the line that enforces it. (Answer: $u32$, i.e.
   $[0, 2^{32}-1]$, at `Zip32AccountIndex.kt#L15`.)
3. **Modify and test.** Add a `sdk-lib` unit test asserting that
   `UnifiedSpendingKey`'s `toString()` does not contain any byte of the key
   (assert it equals `"UnifiedSpendingKey(bytes=***)"`). Run
   `./gradlew :sdk-lib:test`. This pins the redaction behaviour so a future
   refactor cannot silently start logging the key.

## 7. Further reading

- The `librustzcash` (`zip32`, `zcash_keys`) course for the derivation
  arithmetic this chapter treats as a black box.
- [Chapter 9](./09-notes-tree-checkpoints.md) for how an account's notes and
  balances are discovered once its keys exist.
