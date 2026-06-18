---
sidebar_position: 90
title: "Reference: local development cheat sheet"
description: "Every command a contributor needs, anchored to the repository's Makefile and ci-local.sh targets."
---

# Reference: local development cheat sheet

## 1. Why this page exists

A single lookup for every command, anchored to the repository's own
`Makefile` and `scripts/ci-local.sh` so you do not memorise Gradle invocations.
For the reasoning behind these, see
[chapter 3](./03-build-and-contribution-loop.md).

## 2. Toolchain

| Need | Requirement |
|---|---|
| JDK | 17 or 21 (not 25+) |
| Android NDK | `27.0.12077973` (`gradle.properties`) |
| Rust | `1.92.0` + targets armv7/aarch64/i686/x86_64-linux-android |
| min / target SDK | 27 / 36 |

```bash
rustup target add armv7-linux-androideabi aarch64-linux-android \
  i686-linux-android x86_64-linux-android
```

## 3. Commands

These wrap the repository's root `Makefile`:

```makefile reference title="Makefile"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/Makefile#L24-L86
```

| Task | Command | Notes |
|---|---|---|
| Build everything | `./gradlew assemble` or `make build` | debug + release |
| Unit tests | `./gradlew test` or `make test` | no device |
| Format Kotlin | `./gradlew ktlintFormat` or `make format` | |
| Check format | `./gradlew ktlint` or `make check-format` | blocking in CI |
| Static analysis | `./gradlew detektAll` or `make detekt` | blocking in CI |
| Android lint | `make android-lint` | |
| Instrumentation | `./gradlew :sdk-lib:pixel2TargetDebugAndroidTest` | managed device |
| Local CI (style) | `./scripts/ci-local.sh fast` | ~30s; run first |
| Local CI (logic) | `./scripts/ci-local.sh quick` | + unit tests |
| Local CI (all) | `./scripts/ci-local.sh full` | + instrumentation |
| Publish locally | `./gradlew publishToMavenLocal` | API-compat testing |

Run a single focused test:

```bash
./gradlew :sdk-lib:test --tests "*AccountTest*"
```

## 4. Construct a synchronizer and send (consumer sketch)

The minimal public-API sequence ([chapter 11](./11-synchronizer-api.md)):

```kotlin
val synchronizer = Synchronizer.new(/* context, network, alias,
  lightWalletEndpoint, seed, birthday, walletInitMode */)
synchronizer.status.collect { /* INITIALIZING -> SYNCING -> SYNCED */ }
val proposal = synchronizer.proposeTransfer(account, recipient, amount, memo)
synchronizer.createProposedTransactions(proposal, spendingKey).collect { result ->
  /* TransactionSubmitResult per created transaction */
}
```

## 5. Spec pointers

- [`docs/Setup.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Setup.md):
  full setup and the Gradle task list.
- [`scripts/ci-local.sh`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/scripts/ci-local.sh):
  the local CI mirror.

## 6. Exercises

1. From a clean checkout, run `make help` and `./scripts/ci-local.sh help` and
   confirm both print their target lists.
2. Run `./scripts/ci-local.sh fast` and confirm it passes on an unmodified
   tree.
