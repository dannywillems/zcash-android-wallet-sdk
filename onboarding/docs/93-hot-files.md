---
sidebar_position: 93
title: "Reference: hot files"
description: "The most-changed files over the last six months: where contributions actually land, and the chapter that prepares you for each."
---

# Reference: hot files

## 1. Why this page exists

Contributions cluster. The files below changed most over the six months before
this course was pinned (by commit count touching each file). They tell you
where work actually lands and, by extension, where a new contributor is most
likely to be useful. The voting subsystem dominates.

## 2. The list

| Rank | File | Changes | What contributors change | Chapter |
|---|---|---|---|---|
| 1 | `backend-lib/src/main/rust/voting/helpers.rs` | 41 | JNI marshaling, phase constants, witness helpers for voting | [12](./12-voting-subsystem.md) |
| 2 | `backend-lib/.../jni/VotingRustBackendTest.kt` | 34 | instrumentation tests for voting crypto + rounds | [14](./14-testing.md) |
| 3 | `backend-lib/Cargo.toml` | 32 | librustzcash / `zcash_voting` version pins | [13](./13-dependencies-and-build-integrity.md) |
| 4 | `sdk-lib/.../internal/TypesafeVotingBackendImpl.kt` | 29 | typed wrappers + shape validation of voting results | [12](./12-voting-subsystem.md) |
| 5 | `backend-lib/Cargo.lock` | 28 | regenerated on every Cargo pin change | [13](./13-dependencies-and-build-integrity.md) |
| 6 | `backend-lib/.../jni/VotingRustBackend.kt` | 27 | native declarations + the managed `VotingDb` | [12](./12-voting-subsystem.md) |
| 7 | `sdk-lib/.../internal/TypesafeVotingBackend.kt` | 22 | the voting backend interface | [12](./12-voting-subsystem.md) |
| 7 | `CHANGELOG.md` | 22 | every user-facing change | [3](./03-build-and-contribution-loop.md) |
| 9 | `backend-lib/src/main/rust/voting/notes.rs` | 20 | wallet-note extraction + tree-state validation for rounds | [12](./12-voting-subsystem.md) |
| 10 | `sdk-lib/.../SdkSynchronizer.kt` | 19 | the synchronizer implementation | [11](./11-synchronizer-api.md) |
| 11 | `backend-lib/src/main/rust/voting.rs` | 18 | the voting JNI entry module | [12](./12-voting-subsystem.md) |
| 12 | `backend-lib/src/main/rust/voting/delegation.rs` | 15 | governance PCZT / delegation proofs | [12](./12-voting-subsystem.md) |
| 12 | `backend-lib/.../model/voting/JniVotingModels.kt` | 15 | voting JNI carriers (lockstep-sensitive) | [5](./05-jni-rust-boundary.md), [12](./12-voting-subsystem.md) |

## 3. Reading it

Nine of the top twelve files are voting. If you want to contribute where the
project is moving, [chapter 12](./12-voting-subsystem.md) plus the JNI boundary
([chapter 5](./05-jni-rust-boundary.md)) is the path. The non-voting hot files
are `CHANGELOG.md` (touched by every PR) and `SdkSynchronizer.kt` (the public
implementation). Note that hot files are also the files most likely to have
open lockstep gaps (e.g. the missing round-phase-constant equality test,
[chapter 12](./12-voting-subsystem.md) exercise 3).

## 4. Method (so it does not silently rot)

This list was produced by counting commits per file over six months at the
pinned commit:

```bash
git log --since="6 months ago" --pretty=format: --name-only \
  | grep -v '^$' | sort | uniq -c | sort -rn | head -25
```

Re-run it to refresh; it is a snapshot, not a contract.

## 5. Spec pointers

- The chapter linked in each row is the preparation for editing that file.

## 6. Exercises

1. Re-run the command in section 4 against current `main` and compare to the
   table. Has the voting subsystem cooled or stayed hot?
2. Pick the highest-ranked file whose chapter you have read and open it; locate
   one function you can now explain end to end.
