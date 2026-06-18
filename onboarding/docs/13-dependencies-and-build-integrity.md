---
sidebar_position: 13
title: "Dependencies and build integrity"
description: "The Gradle version catalog, dependency locking and checksum verification, the librustzcash Cargo pins, the unstable-voting-circuits feature, and the NDK build workaround."
---

# Dependencies and build integrity

## 1. Why this chapter exists

This SDK pins its dependencies harder than most Android projects, on purpose:
it is wallet software, so a swapped dependency is a security event. There are
two dependency worlds (Gradle/Maven and Cargo) and two integrity mechanisms
(Gradle dependency locking + checksum verification). To bump a version or add a
dependency without breaking the build or the integrity guarantees, you need to
know where versions are declared and how locking works.

## 2. Definitions

**Definition 13.1 (the version catalog).** Maven dependency versions are not
written inline; they are declared as Gradle properties in `gradle.properties`
and assembled into a `libs` version catalog in `settings.gradle.kts`
([chapter 2](./02-module-map.md)). A bump is a one-line change in
`gradle.properties`.

**Definition 13.2 (dependency locking).** Gradle records the resolved version of
every configuration in lockfiles; a resolution that does not match the lock
fails the build. This is enabled by default (overridable by the
`ZCASH_IS_DEPENDENCY_LOCKING_ENABLED` property) so an unexpected transitive
version cannot slip in:

```kotlin reference title="build-conventions/build.gradle.kts"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/build-conventions/build.gradle.kts#L24-L37
```

**Definition 13.3 (Cargo pins).** The Rust crate's dependencies are pinned in
`backend-lib/Cargo.toml` with a committed `Cargo.lock`. The Zcash crypto stack
is pinned here; bumping any of it is a deliberate, reviewed change.

**Invariant 13.4 (Orchard pin tracks the voting crate).** Because `zcash_voting`
uses Orchard's unstable voting-circuits API, the direct `orchard` dependency is
pinned to the exact same version (`=0.13.1`) and enables the same feature. They
must move together.

## 3. The code

### Maven side: catalog + locking

The version catalog is built in `settings.gradle.kts` from `gradle.properties`
values ([chapter 2](./02-module-map.md) embeds the include block; the catalog
itself spans the `versionCatalogs { ... }` block). Locking is configured in the
convention build above. The practical consequence: if you add or bump a Maven
dependency you must also regenerate the lockfiles, or the build fails. This is
the integrity feature `docs/Setup.md` warns about when it says "the build will
fail unless the locks are also updated".

### Cargo side: the Zcash crypto stack

The librustzcash pins are the cryptographic substance of the SDK
([chapter 2](./02-module-map.md) embeds the core block). The Orchard pin is
exact and feature-gated for voting:

```toml reference title="backend-lib/Cargo.toml"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/Cargo.toml#L20-L20
```

The voting dependency is documented in the manifest itself, including which
features are on and why, and where the share-nullifier circuit lives upstream:

```toml reference title="backend-lib/Cargo.toml"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/Cargo.toml#L88-L111
```

This is the Cargo feature pattern: `zcash_voting` ships with
`default-features = false` and turns on only `client-pir` (delegation proof
precompute + generation) and `client-tree-sync` (vote commitment tree sync and
VAN witnesses). Its stability is "unstable" by construction; the SDK gates the
voting API accordingly ([chapter 12](./12-voting-subsystem.md)).

### The NDK build workaround

`backend-lib/build.rs` carries a real, documented workaround: on x86_64 Android,
SQLite's long-double emulation needs `__extenddftf2`, which Rust's
`compiler-builtins` does not provide, so the build links the NDK's
`libclang_rt.builtins-x86_64-android`:

```rust reference title="backend-lib/build.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/build.rs#L19-L80
```

This depends on the exact NDK version (`ANDROID_NDK_VERSION=27.0.12077973` in
`gradle.properties`) and the clang major version constant in `build.rs`; a
mismatched NDK breaks the x86_64 build (used by emulators).

## 4. Failure modes

- **Bumping a version without updating lockfiles.** The build fails with a lock
  mismatch. The fix is to regenerate the locks, not to disable locking. Caught
  by: the Gradle build (lock verification) and the `check_properties` CI job.
- **Moving the Orchard pin without the voting crate.** Violates Invariant 13.4;
  `zcash_voting` will fail to compile against a different Orchard. Caught by:
  the Rust build; documented in the Cargo.toml comment.
- **Wrong NDK version.** A different NDK changes the clang runtime path in
  `build.rs` and breaks the x86_64 link. Caught by: the `backend-lib` Rust
  build on x86_64 (emulator targets); `scripts/ci-local.sh full`.
- **Adding a dependency without review.** This is wallet software; a new
  transitive can be a supply-chain risk. The locking + checksum verification is
  the technical control, but the social control (review, `CONTRIBUTING.md`) is
  the real gate. Caught by: review; locking catches silent changes.

## 5. Spec pointers

- [`docs/Setup.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Setup.md):
  the dependency-locking and checksum behaviour and the Intel-machine
  workaround (`ZCASH_IS_DEPENDENCY_LOCKING_ENABLED=false`).
- [Gradle dependency locking](https://docs.gradle.org/current/userguide/dependency_locking.html):
  the mechanism of Definition 13.2.
- [librustzcash](https://github.com/zcash/librustzcash): the upstream of the
  Cargo pins.
- The Cargo.toml comment block (embedded above) for the `zcash_voting` /
  `voting-circuits` upstream links.

## 6. Exercises

1. **Answer in the code.** Where is the `KOTLIN_VERSION` value that the version
   catalog uses actually written? (Answer: `gradle.properties`
   (`KOTLIN_VERSION=...`), consumed in `settings.gradle.kts`'s
   `versionCatalogs` block.)
2. **Answer in the code.** Why is `orchard` pinned with `=0.13.1` (exact)
   rather than `0.13.1` (caret)? (Answer: it must match the Orchard version
   `zcash_voting` builds against; Invariant 13.4, documented at
   `Cargo.toml#L88-L94`.)
3. **Bump and lock (dry run).** Pick a non-Zcash Maven dependency (e.g. a test
   library) and bump its version property in `gradle.properties`. Run
   `./gradlew help` (or a resolving task) and observe the lock-mismatch failure;
   then regenerate locks with the project's documented command. Revert. This
   teaches the locking workflow without touching a security-critical pin.

## 7. Further reading

- [Chapter 12](./12-voting-subsystem.md): the consumer of the
  `unstable-voting-circuits` feature pinned here.
- [`docs/Build.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Build.md):
  build-integrity notes.
