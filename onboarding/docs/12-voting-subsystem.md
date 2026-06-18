---
sidebar_position: 12
title: "The voting subsystem"
description: "The active development hot-spot: zcash_voting over JNI, the share nullifier and vote commitment, delegation proofs, the managed VotingDb, and the reentrancy guard."
---

# The voting subsystem

## 1. Why this chapter exists

The voting subsystem is the most actively changed part of the SDK
([the top hot files are all voting](./93-hot-files.md)). It wraps the
`zcash_voting` crate to let a wallet participate in Zcash governance rounds:
delegate voting authority, generate zero-knowledge proofs of eligibility, and
cast weighted votes as encrypted shares. It is also where the JNI boundary is
most demanding: opaque DB handles, a mutex, a reentrancy guard, and strict
shape validation of cryptographic outputs. If you contribute here you touch
real cryptography; this chapter states the relations formally before the code.

## 2. Definitions

The voting circuits live in `zcash_voting` (and use Orchard's
`unstable-voting-circuits` feature, [chapter 13](./13-dependencies-and-build-integrity.md)).
The SDK consumes them; it does not implement the proofs. The objects the SDK
code names:

**Definition 12.1 (vote weight decomposition).** A wallet's voting weight $w$ is
decomposed into a fixed number of shares (`VOTE_SHARE_COUNT = 16`). The Rust
`decompose_weight` returns the exact per-share weights summing to $w$. This is
what lets a vote be cast as a set of shares rather than a single revealing
amount.

**Definition 12.2 (share reveal nullifier).** For a vote commitment
$\mathsf{vc} \in \{0,1\}^{8 \cdot \mathsf{VOTE\_COMMITMENT\_BYTES}}$, a share
index $i \in \{0, \dots, 2^{32}-1\}$, and a blind
$b \in \{0,1\}^{8 \cdot \mathsf{BLIND\_BYTES}}$, the _share reveal nullifier_ is
$$ \mathsf{nf}_{\text{share}} = \mathsf{ShareNullifier}(\mathsf{vc}, i, b) \in
\{0,1\}^{8 \cdot \mathsf{SHARE\_NULLIFIER\_BYTES}}, $$
a deterministic 32-byte value. It prevents a share from being revealed twice.
The function is **not symmetric** in its byte arguments: swapping $\mathsf{vc}$
and $b$ yields a different nullifier (this is asserted by a test, see below).

**Definition 12.3 (delegation proof relation).** Delegation produces a proof
with a fixed public-input shape: `DELEGATION_PUBLIC_INPUT_COUNT = 14` field
elements, each 32 bytes; a governance submission carries
`GOVERNANCE_NULLIFIER_COUNT = 5` nullifiers. The SDK does not verify the proof
(the voting service does); it validates the **shape** of what Rust returns
before trusting it, which is the typed wrapper's job.

**Definition 12.4 (round phases).** A round progresses through phases, fixed in
both Rust and Kotlin: `INITIALIZED (0)`, `HOTKEY_GENERATED (1)`,
`DELEGATION_CONSTRUCTED (2)`, `DELEGATION_PROVED (3)`, `VOTE_READY (4)`. The
phase constants must match across the boundary (Invariant 5.3).

## 3. The code

### The module layout

`voting.rs` is the JNI entry point; the work is split across submodules
(`db`, `delegation`, `helpers`, `notes`, `progress`, `recovery`, `rounds`,
`share_tracking`, `tree`, `vote`):

```rust reference title="backend-lib/src/main/rust/voting.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/voting.rs#L23-L46
```

### The share nullifier, end to end

The Rust export takes fixed-size byte arrays, calls
`voting::share_tracking::compute_share_nullifier`, and returns 32 bytes, all
inside the `catch_unwind` firewall ([chapter 5](./05-jni-rust-boundary.md)):

```rust reference title="backend-lib/src/main/rust/voting/share_tracking.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/voting/share_tracking.rs#L8-L29
```

The Kotlin wrapper is a thin `suspend fun` on `Dispatchers.IO`:

```kotlin reference title="backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/VotingRustBackend.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/VotingRustBackend.kt#L54-L61
```

### The managed VotingDb handle

Unlike the stateless `RustBackend`, voting keeps a stateful database. `openVotingDb`
returns a `VotingDb` wrapping an opaque `Long` handle into a Rust-side registry;
operations serialise through a mutex and dispatch to `DATABASE_IO`:

```kotlin reference title="backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/VotingRustBackend.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/VotingRustBackend.kt#L245-L256
```

### The reentrancy guard

Proof generation is slow and reports progress through a callback. If that
callback called back into the same `VotingDb` it would deadlock on the mutex,
so a guard rejects reentrant calls:

```kotlin reference title="backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/VotingRustBackend.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/VotingRustBackend.kt#L816-L824
```

### Shape validation of cryptographic results

The typed layer (`TypesafeVotingBackendImpl`) does not trust raw JNI results:
it checks the field-element counts and byte sizes of Definition 12.3 before
constructing the typed result. The `Jni*` voting carriers also redact their
secret fields in `toString`:

```kotlin reference title="backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/model/voting/JniVotingModels.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/model/voting/JniVotingModels.kt#L148-L196
```

## 4. Failure modes

- **Wrong field-element count / byte size from Rust.** A delegation proof with
  other than 14 public inputs, or a submission with other than 5 nullifiers,
  must be rejected, not passed on. Caught by:
  `TypesafeVotingBackendImplTest` (asserts the 14-count, 32-byte, and
  5-nullifier shapes); `JniVotingModelsTest` (constructor signatures).
- **Calling a `VotingDb` method from inside its own progress callback.**
  Deadlocks without the guard. Caught by: the reentrancy guard throws; covered
  by the guard logic at `VotingRustBackend.kt#L816-L824`.
- **Phase-constant drift across the boundary.** Changing a phase value in Rust
  without the Kotlin `JniRoundPhase` (or vice versa) silently misinterprets
  round state. Caught by: no direct test asserts equality of the two constant
  sets; audit / review. (A good first contribution: add one.)
- **Logging a `JniVoteCommitmentResult`.** It carries secret share blinds and
  randomness; its `toString` is redacted. Bypassing it leaks vote secrets.
  Caught by: the redacted `toString` at `JniVotingModels.kt#L196`; logging raw
  fields is audit-only.
- **Treating the nullifier function as symmetric.** Swapping arguments yields a
  different value (Definition 12.2). Caught by:
  `compute_share_nullifier_returns_known_vector` asserts the swap differs.

## 5. Spec pointers

- [`zcash_voting`](https://github.com/zcash/librustzcash) (and the
  `orchard` `unstable-voting-circuits` feature): the proofs, share scheme, and
  nullifier construction the SDK consumes. This is the authoritative source for
  Definitions 12.1-12.3.
- [Zcash Protocol Specification](https://zips.z.cash/protocol/protocol.pdf):
  the Orchard primitives the voting circuits build on.
- The `orchard` onboarding course for the underlying circuit and gadget
  details.

## 6. Exercises

1. **Compute against a test vector.** Read
   `compute_share_nullifier_returns_known_vector`
   (`VotingRustBackendTest.kt#L106-L114`). It asserts
   `computeShareNullifier(VOTE_COMMITMENT, SHARE_INDEX, BLIND)` equals a fixed
   `EXPECTED_NULLIFIER` and that swapping `VOTE_COMMITMENT` and `BLIND` differs.
   State, in terms of Definition 12.2, what property the second assertion pins
   down. (Answer: argument-order sensitivity / non-symmetry of
   $\mathsf{ShareNullifier}$.)
2. **Answer in the code.** What three malformed-input cases does
   `compute_share_nullifier_rejects_malformed_inputs` require to throw
   `RuntimeException`? (Answer: a short vote-commitment field, a short blind,
   and an out-of-range share index; `VotingRustBackendTest.kt#L117-L130`.)
3. **Add a regression test.** There is currently no automated test asserting
   the Rust round-phase constants equal the Kotlin `JniRoundPhase` values
   (Definition 12.4). Write one in `sdk-lib` (or `backend-lib`) that asserts
   each phase integer matches, and run `./gradlew :sdk-lib:test`. This closes a
   real lockstep gap (Failure mode above).

## 7. Further reading

- [Chapter 5](./05-jni-rust-boundary.md) for the JNI boundary the voting code
  stresses hardest.
- [Chapter 13](./13-dependencies-and-build-integrity.md) for the
  `unstable-voting-circuits` Orchard feature this subsystem depends on.
