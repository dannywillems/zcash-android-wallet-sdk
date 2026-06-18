---
sidebar_position: 4
title: "The five data-model representations"
description: "Primitive, JNI, Network, Unsafe, and SDK tiers: how the same value is retyped as it crosses each boundary, and where validation happens."
---

# The five data-model representations

## 1. Why this chapter exists

A single value (a block, an account, a balance) is represented five different
ways as it travels from the network or the Rust core to the public API. If you
do not know which tier you are holding, you will either re-validate something
already validated or, worse, trust something unvalidated. This chapter names
the five tiers, gives a concrete type for each, and shows the two transitions
where validation actually happens. The upstream summary is in
[`docs/Architecture.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Architecture.md):

```text reference title="docs/Architecture.md"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Architecture.md#L30-L37
```

## 2. Definitions

**Definition 4.1 (the five tiers).** For a logical value $x$, the SDK may hold
it as:

1. **Primitive**: raw JNI-compatible scalars (`Int`, `Long`, `String`,
   `ByteArray`). No type identity, no validation. The argument and return types
   of `external fun` declarations.
2. **JNI**: a `@Keep`-annotated `Jni*` class constructed across the JNI
   boundary by Rust. Carries shape validation in its `init {}` block but no
   semantic guarantees.
3. **Network**: the protobuf wire type generated from `.proto` by `protoc`
   (package `cash.z.wallet.sdk.internal.rpc`). Exactly what lightwalletd sent.
4. **Unsafe**: a Kotlin wrapper over a Network value, suffixed `Unsafe`,
   produced by `lightwallet-client-lib`. Decoded but **not** validated; may be
   orphaned, malicious, or malformed.
5. **SDK**: the public, fully typed, invariant-enforcing value in
   `sdk-lib/.../model/` (or `sdk-incubator-lib`). What a consumer sees.

**Invariant 4.2 (validation lives at two transitions).** Tiers 1-4 carry at
most shape checks. Semantic validation happens at exactly two places: the
Network/Unsafe-to-Rust transition, where the Rust core (`scanBlocks`) validates
compact blocks against the commitment tree and consensus rules; and the
JNI-to-SDK transition, where SDK constructors enforce domain invariants. A
contributor adding a new public type must put its invariant in the SDK
constructor, not assume the lower tiers checked it.

## 3. The code, tier by tier

### Tier 1: Primitive

The native method declarations speak only primitives. The seed is a
`ByteArray`, the network a `jint`, a height a `jlong`. There is no
`UnifiedSpendingKey` type at this layer; the USK is just bytes:

```kotlin reference title="backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/RustBackend.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/RustBackend.kt#L622-L630
```

### Tier 2: JNI

A `Jni*` class is constructed by Rust via `env.new_object`. Its `init {}` block
asserts the shape contract (here: the account UUID is exactly 16 bytes, the
seed fingerprint exactly 32 if present). This is the wallet's first line of
defence against a `.so` that returns the wrong shape:

```kotlin reference title="backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/model/JniAccount.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/model/JniAccount.kt#L22-L43
```

### Tier 3 and Tier 4: Network and Unsafe

The Network tier is the generated protobuf (`CompactBlock` from
`compact_formats.proto`, [chapter 1](./01-light-client-lineage.md)). The
client immediately wraps it into an `Unsafe` Kotlin type. The `Unsafe` suffix
is a deliberate warning: the value is decoded but unvalidated.

```kotlin reference title="lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/model/CompactBlockUnsafe.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/model/CompactBlockUnsafe.kt#L23-L33
```

A `CompactBlockUnsafe` is handed to the Rust core for scanning; the Rust core,
not Kotlin, decides whether its contents are valid against the commitment tree.

### Tier 5: SDK

The public types enforce invariants in their constructors. `Zatoshi` rejects
any value outside $[0,\ 21{,}000{,}000 \times 10^8]$ zatoshi at construction:

```kotlin reference title="sdk-lib/src/main/java/cash/z/ecc/android/sdk/model/Zatoshi.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/main/java/cash/z/ecc/android/sdk/model/Zatoshi.kt#L10-L34
```

**Definition 4.3 (Zatoshi).** $\mathsf{Zatoshi} = \{n \in \mathbb{Z} : 0 \le n
\le 21{,}000{,}000 \cdot 10^8\}$, the atomic ZEC unit; $10^8$ zatoshi $=$ 1 ZEC.
The upper bound is the maximum money supply. Arithmetic on `Zatoshi` re-checks
the bound.

The JNI-to-SDK transition is explicit: an SDK type has a `new(jni: Jni...)`
factory that maps and validates. For example `AccountBalance.new(jni)` builds
the `WalletBalance` triples from a `JniAccountBalance`, and `Account.new(jni)`
turns a `JniAccount` into the public `Account`. The
[keys chapter](./06-keys-and-derivation.md) walks `UnifiedSpendingKey`, whose
`new` even round-trips through Rust to validate the encoding.

## 4. Failure modes

- **Trusting an `Unsafe` value.** Treating a `*Unsafe` type as validated (e.g.
  using a block's claimed height without scanning) lets a malicious server feed
  the wallet garbage. The rule: `Unsafe` values are only ever passed to the
  Rust core, never acted on directly. Caught by: `lightwallet-client-lib` unit
  tests on the `*Unsafe` mappers; semantic validation is the Rust core's job
  (librustzcash tests).
- **Putting an invariant in the wrong tier.** Adding a `require` to a `Jni*`
  class that rejects valid edge cases can crash the `.so`'s `new_object` call.
  `AGENTS.md` warns explicitly: keep `Jni*` validation to shape only, and put
  soft/semantic validation in the SDK handler layer. Caught by:
  instrumentation tests that construct `Jni*` objects from Rust.
- **Skipping the SDK constructor.** Constructing an SDK value without its
  factory bypasses the invariant. SDK constructors are `private` /
  `internal` for this reason. Caught by: the compiler (visibility) plus the
  unit tests on the model types.

## 5. Spec pointers

- [`docs/Architecture.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Architecture.md):
  the five-representation list (Primitive, JNI, Network, Unsafe, SDK) this
  chapter formalises.
- [Zcash Protocol Specification](https://zips.z.cash/protocol/protocol.pdf)
  section 5.5: the maximum money supply that bounds `Zatoshi`.

## 6. Exercises

1. **Answer in the code.** Name the tier of each of these types:
   `CompactBlockUnsafe`, `JniAccount`, `Account`, `cash.z.wallet.sdk.internal.rpc.CompactFormats.CompactBlock`,
   and the `ByteArray seed` parameter of `RustBackend.createAccount`. (Answers:
   Unsafe, JNI, SDK, Network, Primitive.)
2. **Answer in the code.** Construct (on paper) a `Zatoshi` of
   `21_000_001 * 100_000_000`. What happens, and on which line? (Answer:
   `Zatoshi.kt#L15` throws via `require`.)
3. **Modify and test.** Write a `sdk-lib` unit test that asserts
   `Zatoshi(Zatoshi.MAX_INCLUSIVE + 1)` throws `IllegalArgumentException`, and
   one that asserts `Zatoshi(0)` succeeds. Run `./gradlew :sdk-lib:test`. This
   confirms the SDK-tier invariant is the one doing the work.

## 7. Further reading

- [Chapter 5](./05-jni-rust-boundary.md) for how Tier 1 and Tier 2 values
  actually cross into Rust and back.
