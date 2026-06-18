---
sidebar_position: 2
title: "The module map"
description: "Every Gradle module in the SDK, what it owns, what depends on it, and the single Rust crate underneath."
---

# The module map

## 1. Why this chapter exists

The repository is a Gradle multi-module build with one embedded Rust crate.
You cannot navigate the code without knowing which module owns a type and which
direction the dependencies point. This is the chapter you will reopen most
often: it names every module, its one-line responsibility, the tests that
exercise it, and the dependency edges that constrain where new code may live.
The module list is declared in
[`settings.gradle.kts`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/settings.gradle.kts).

## 2. Definitions

**Definition 2.1 (module dependency graph).** The build is the directed graph
below; an edge $A \to B$ means $B$ depends on $A$ (so $A$ must compile first
and may not reference $B$). It is declared by the `include(...)` lines:

```kotlin reference title="settings.gradle.kts"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/settings.gradle.kts#L282-L291
```

```mermaid
flowchart TB
  backendLib[backend-lib: JNI + Rust] --> sdkLib[sdk-lib: public SDK]
  lwc[lightwallet-client-lib: gRPC] --> sdkLib
  sdkLib --> demoApp[demo-app]
  sdkLib --> incubator[sdk-incubator-lib]
  incubator --> demoApp
  sdkLib --> darkside[darkside-test-lib]
  demoApp --> bench[demo-app-benchmark-test]
```

**Invariant 2.2 (one Rust crate).** All Rust code lives under
`backend-lib/src/main/rust/`. No other module contains Rust. Every call from
Kotlin into the Zcash cryptography crosses the JNI boundary defined in
`backend-lib` ([chapter 5](./05-jni-rust-boundary.md)). A change to a Zcash
crypto crate version is a one-file change to `backend-lib/Cargo.toml`.

## 3. The code: the modules

### backend-lib (the native floor)

Owns the JNI surface and the only Rust in the repository. It contains:

- `src/main/rust/lib.rs` and `src/main/rust/voting*`: the `#[no_mangle]`
  `Java_..._RustBackend_*` and `..._VotingRustBackend_*` exports that wrap
  librustzcash and `zcash_voting`.
- `src/main/java/.../jni/RustBackend.kt`, `RustDerivationTool.kt`,
  `VotingRustBackend.kt`: the Kotlin classes declaring the `external fun`
  native methods.
- `src/main/java/.../internal/model/Jni*.kt`: the `@Keep` data carriers that
  cross the boundary.
- `Cargo.toml`: the librustzcash dependency pins.

The Rust crate dependencies are the cryptographic substance of the whole SDK:

```toml reference title="backend-lib/Cargo.toml"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/Cargo.toml#L18-L43
```

Tests: `backend-lib/src/test/...` (JVM unit, e.g. `JniVotingModelsTest`) and
`backend-lib/src/androidTest/...` (instrumentation, e.g.
`VotingRustBackendTest`, which actually loads the `.so`).

### sdk-lib (the public SDK)

The library consumers depend on. Owns the public API and almost all of the
SDK's own logic:

- [`Synchronizer`](./11-synchronizer-api.md) / `SdkSynchronizer`: the entry
  point.
- [`CompactBlockProcessor`](./08-sync-and-spend-before-sync.md): the sync state
  machine.
- [`DerivationTool`](./06-keys-and-derivation.md): keys and addresses.
- `internal/transaction/*`: [proposal, creation, broadcast](./10-transactions.md).
- `internal/TypesafeBackend*` and `TypesafeVotingBackend*`: typed wrappers over
  the raw JNI `backend-lib` classes.
- `model/*`: the [SDK-tier types](./04-data-model.md) (`Zatoshi`, `Account`,
  `WalletBalance`, ...).
- `assets/co.electriccoin.zcash/checkpoint/{mainnet,testnet}`: bundled
  [checkpoints](./09-notes-tree-checkpoints.md).

Tests: `sdk-lib/src/test/...` (small, plain-Kotlin unit) and
`sdk-lib/src/androidTest/...` (the bulk; Android-integration and sync tests).

### lightwallet-client-lib (the network edge)

The gRPC client for lightwalletd. Owns the `.proto` files, the generated stubs,
the `LightWalletClient` interface and impl, the `*Unsafe` wire models, and the
`Response<T>` failure taxonomy. Generally not a stable public API. Covered in
[chapter 7](./07-lightwalletd-grpc-client.md).

### sdk-incubator-lib (pre-stable APIs)

Staging area for APIs that may be promoted to `sdk-lib`. Classes are packaged
to match the SDK so promotion does not change the import path. Owns
`SeedPhrase` (BIP-39), `PersistableWallet`, and `WalletAddress`. Consumers may
use it but should expect churn (per
[`docs/Architecture.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Architecture.md)).

### darkside-test-lib (adversarial integration tests)

Integration tests that run against a localhost lightwalletd in _darkside_ mode,
where the test controls what the "server" serves (staged blocks, reorgs). Not
in the default test suite; requires manual setup. This is where reorg and
chain-continuity regressions are caught. The darkside gRPC surface is
`darkside.proto`.

### demo-app and demo-app-benchmark-test

A primitive app exercising the SDK, and a macrobenchmark module. The demo app
has `Zcashmainnet`/`Zcashtestnet` product flavors. Useful as a worked example
of consuming the public API end to end.

## 4. Failure modes

- **Putting logic in the wrong module.** New public types belong in `sdk-lib`;
  truly experimental ones in `sdk-incubator-lib`. Network types belong in
  `lightwallet-client-lib`. Adding a Kotlin model that mirrors a Rust struct
  belongs in `backend-lib` (`Jni*`) plus a typed wrapper in `sdk-lib`. Getting
  this wrong creates a dependency-direction violation that fails the build.
  No automated test names this; caught by the compiler and review.
- **Editing generated protobuf by hand.** The `cash.z.wallet.sdk.internal.rpc`
  classes are generated from `.proto` at build time; hand edits are lost on the
  next build. Change the `.proto` instead. No automated test; caught by build.
- **Forgetting the JNI lockstep.** Touching a `Jni*` class without the matching
  Rust `env.new_object`/`get_field` change (or vice versa) compiles on each
  side but crashes at runtime when the `.so` constructs the object. Caught by:
  `backend-lib` `JniVotingModelsTest` (signatures) and the `androidTest`
  instrumentation suite. See [chapter 5](./05-jni-rust-boundary.md).

## 5. Spec pointers

- [`docs/Architecture.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Architecture.md):
  the upstream module overview and the five-tier data model this course
  expands in [chapter 4](./04-data-model.md).
- [librustzcash](https://github.com/zcash/librustzcash): the workspace whose
  crates `backend-lib/Cargo.toml` pins; its own onboarding course explains the
  crate split (`zcash_client_backend`, `zcash_client_sqlite`,
  `zcash_primitives`, ...).

## 6. Exercises

1. **Answer in the code.** Which module declares `class SdkSynchronizer`, and
   which declares `class RustBackend`? Give the file paths. (Hint: search the
   tree; one is in `sdk-lib`, one in `backend-lib`.)
2. **Answer in the code.** `settings.gradle.kts` lists six `include(...)`
   modules plus one `includeBuild`. Name the `includeBuild` target and say why
   it is an included _build_ rather than a module. (Answer:
   `settings.gradle.kts#L282-L291`; it is `build-conventions`, the Gradle
   convention plugins.)
3. **Modify the build.** Run `./gradlew projects` from the repo root and
   compare the printed project tree to the Mermaid graph above. Then add a
   throwaway `include("scratch")` line, re-run, and confirm Gradle reports the
   missing module. Revert. This verifies you can read the module declaration
   and that the graph is authoritative.

## 7. Further reading

- [Chapter 13](./13-dependencies-and-build-integrity.md) for how the version
  catalog in `settings.gradle.kts` and dependency locking pin every artifact.
