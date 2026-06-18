---
sidebar_position: 14
title: "Testing: unit, instrumentation, and darkside"
description: "The three test tiers, what each catches, where the JNI signature and shape tests live, and how darkside tests stage adversarial chains."
---

# Testing: unit, instrumentation, and darkside

## 1. Why this chapter exists

A PR's testing decides whether it is mergeable and whether it is safe. This SDK
has three test tiers with different costs and different reach, and a few tests
exist specifically to catch the failure modes other chapters flag (JNI
signature drift, cryptographic shape, reorg handling). To know where to add a
test for your change, and which `ci-local.sh` stage runs it, read this chapter.

## 2. Definitions

**Definition 14.1 (the three tiers).**

1. **Unit** (`*/src/test/...`): plain-JVM tests, no device, no `.so`. Fast.
   Cover pure Kotlin: model invariants, conversions, the `Response` taxonomy,
   `Jni*` constructor signatures. Run by `./gradlew test` (CI:
   `test_android_modules_unit`; `ci-local.sh quick`).
2. **Instrumentation** (`*/src/androidTest/...`): run on a device/emulator,
   load the native `.so`, exercise the JNI boundary and real sync logic. Run on
   emulator.wtf in CI; locally via Gradle Managed Devices
   (`pixel2TargetDebugAndroidTest`; `ci-local.sh full`).
3. **Darkside** (`darkside-test-lib/src/androidTest/...`): instrumentation
   tests against a localhost lightwalletd in _darkside_ mode, where the test
   controls what the "server" serves. Not in the default suite; manual setup.

**Invariant 14.2 (a regression needs a test at the right tier).** A pure-Kotlin
invariant goes in a unit test; anything that crosses JNI or depends on real
scanning needs instrumentation; anything depending on chain shape (reorgs,
staged blocks, multi-recipient sends) needs darkside.

## 3. The code

### Unit tier: shape and invariants

The `Jni*` constructor-signature tests are the cheapest defence against the
lockstep failure of [chapter 5](./05-jni-rust-boundary.md). They assert the
Kotlin constructors have exactly the shape Rust constructs:

```kotlin reference title="backend-lib/src/test/java/cash/z/ecc/android/sdk/internal/model/voting/JniVotingModelsTest.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/test/java/cash/z/ecc/android/sdk/internal/model/voting/JniVotingModelsTest.kt#L39-L74
```

SDK model invariants ([chapter 4](./04-data-model.md)) are unit-tested too
(e.g. `sdk-lib/src/test/.../model/AccountTest.kt`,
`.../ext/ConversionsTest.kt`).

### Unit tier: cryptographic shape validation

`TypesafeVotingBackendImplTest` enforces the delegation-proof shapes of
[chapter 12](./12-voting-subsystem.md) (Definition 12.3): 14 public inputs,
32-byte elements, 5 governance nullifiers:

```kotlin reference title="sdk-lib/src/androidTest/java/cash/z/ecc/android/sdk/internal/TypesafeVotingBackendImplTest.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/sdk-lib/src/androidTest/java/cash/z/ecc/android/sdk/internal/TypesafeVotingBackendImplTest.kt#L51-L97
```

### Instrumentation tier: the real boundary

`VotingRustBackendTest` loads the `.so` and runs the cryptographic operations
against known vectors and malformed inputs ([chapter 12](./12-voting-subsystem.md)),
which is the only tier that actually exercises the Rust voting code:

```kotlin reference title="backend-lib/src/androidTest/java/cash/z/ecc/android/sdk/internal/jni/VotingRustBackendTest.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/androidTest/java/cash/z/ecc/android/sdk/internal/jni/VotingRustBackendTest.kt#L106-L130
```

### Darkside tier: adversarial chains

The darkside tests stage blocks, reorgs, and transactions to exercise the sync
and transaction paths under conditions a real server would not reproduce on
demand: multi-account, transparent, multi-recipient, and outbound flows
(`darkside-test-lib/src/androidTest/.../darkside/`). This is where the
reorg/continuity failure modes of [chapter 8](./08-sync-and-spend-before-sync.md)
are actually caught.

## 4. Failure modes

- **Testing a JNI change only at the unit tier.** A signature test confirms the
  Kotlin shape but not that the running `.so` constructs it correctly; only
  instrumentation loads the `.so`. Caught by: `VotingRustBackendTest` (instrumentation);
  the unit `JniVotingModelsTest` is necessary but not sufficient.
- **Testing reorg logic without darkside.** A unit or plain instrumentation
  test cannot stage a reorg; the continuity path goes untested. Caught by:
  `darkside-test-lib` (manual setup); there is **no automated test in the
  default suite** for reorgs, so this is a real coverage edge.
- **Relying on CI to run instrumentation on a fork.** The emulator.wtf job is
  gated on a secret you will not have; fork CI skips it. Caught by: run
  `ci-local.sh full` locally (Gradle Managed Devices) before claiming
  instrumentation passes.
- **Flaky tests from a shared synchronizer.** Instrumentation tests that share
  a wallet DB or synchronizer across cases corrupt each other. Caught by: test
  isolation conventions in `sdk-lib/src/androidTest`; review.

## 5. Spec pointers

- [`docs/testing/Testing.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/testing/Testing.md):
  the test strategy overview.
- [`docs/testing/Darkside.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/testing/Darkside.md):
  how to set up and run the darkside server and tests.
- [`darkside.proto`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/proto/darkside.proto):
  the staging API the darkside tests drive.
- [`scripts/ci-local.sh`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/scripts/ci-local.sh):
  which stage runs which tier ([chapter 3](./03-build-and-contribution-loop.md)).

## 6. Exercises

1. **Answer in the code.** Which test asserts that a delegation proof must have
   exactly 14 public inputs, and which tier is it? (Answer:
   `delegation_proof_result_checks_public_input_count` in
   `TypesafeVotingBackendImplTest.kt#L51`.)
2. **Answer in the code.** Name two darkside test files and the scenario each
   exercises. (Answer: e.g. `OutboundTransactionsTest.kt` (sending),
   `MultiRecipientIntegrationTest.kt` (multi-recipient sends), under
   `darkside-test-lib/src/androidTest/.../darkside/`.)
3. **Add a unit test.** Pick an SDK model invariant from
   [chapter 4](./04-data-model.md) or [chapter 6](./06-keys-and-derivation.md)
   that is not yet covered (e.g. a `Zip32AccountIndex` out-of-range rejection)
   and add a `sdk-lib` unit test for it. Run `./gradlew :sdk-lib:test`. This is
   the cheapest tier and a realistic first PR.

## 7. Further reading

- [Chapter 3](./03-build-and-contribution-loop.md): the CI jobs each tier maps
  to and the local mirror.
- [The PR checklist](./91-pr-checklist.md): which tier your change needs before
  pushing.
