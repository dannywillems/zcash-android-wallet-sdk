---
sidebar_position: 5
title: "The JNI / Rust backend boundary"
description: "How Kotlin calls librustzcash over JNI: external fun declarations, the catch_unwind panic firewall, secret handling, and the lockstep contract."
---

# The JNI / Rust backend boundary

## 1. Why this chapter exists

Every cryptographic operation in the SDK crosses one boundary: Kotlin
`external fun` to a `#[no_mangle]` Rust export in `backend-lib/src/main/rust/`.
This is the single most error-prone place to contribute, because a mistake
compiles cleanly on both sides and only crashes at runtime when the `.so`
constructs an object with the wrong shape. This chapter shows the call shape,
the panic firewall that stops a Rust panic from becoming undefined behaviour,
how secrets are wrapped, and the lockstep rule `AGENTS.md` insists on.

## 2. Definitions

**Definition 5.1 (the boundary).** For each native operation there are two
declarations that must agree:

- a Kotlin `external fun name(args): R` in
  `backend-lib/.../jni/{RustBackend,RustDerivationTool,VotingRustBackend}.kt`,
  and
- a Rust `pub extern "C" fn Java_<class>_<name>(env, class, args) -> jobject`
  in `backend-lib/src/main/rust/`.

The function name on the Rust side encodes the fully-qualified Kotlin class and
method (`Java_cash_z_ecc_android_sdk_internal_jni_RustBackend_createAccount`).
The JVM resolves the `external fun` to that symbol by name at load time.

**Definition 5.2 (the JVM type descriptor).** When Rust constructs a Kotlin
object with `env.new_object(class, descriptor, args)`, the `descriptor` is a
JVM method signature string. The mapping:

| Descriptor | Kotlin type |
|---|---|
| `Ljava/lang/String;` | `String` |
| `[B` | `ByteArray` |
| `[L...;` | object array |
| `J` | `Long` |
| `I` | `Int` |
| `Z` | `Boolean` |
| `V` | return `void` |

So a `JniAccount(name: String?, uuid: ByteArray, index: Long, ...)` is
constructed with descriptor `(Ljava/lang/String;[BJ...)V`. The argument order
in the descriptor must match the Kotlin constructor parameter order exactly.

**Invariant 5.3 (lockstep).** A change to a `Jni*` constructor (add/reorder a
field, change a type) requires the matching change to the Rust
`env.new_object` descriptor and argument list, and vice versa. The two sides
compile independently; only a runtime construction reveals a mismatch. This is
the rule `AGENTS.md` states for the `backend-lib/src/main/rust/*` and `Jni*`
boundary.

## 3. The code

### The call shape

A representative export, `createAccount`. Note the structure repeated by every
export: take primitive JNI args, wrap the whole body in `catch_unwind`, parse
each argument into a librustzcash type, do the work, encode the result:

```rust reference title="backend-lib/src/main/rust/lib.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/lib.rs#L448-L471
```

The matching Kotlin declaration is pure primitives (Tier 1 of
[chapter 4](./04-data-model.md)):

```kotlin reference title="backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/RustBackend.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/java/cash/z/ecc/android/sdk/internal/jni/RustBackend.kt#L622-L630
```

### The panic firewall

A Rust panic unwinding across the FFI boundary is undefined behaviour. Every
export wraps its body in `catch_unwind`, which asserts the `JNIEnv` is
unwind-safe (per jni-rs issue 432) and converts a panic into a `thread::Result`:

```rust reference title="backend-lib/src/main/rust/utils.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/utils.rs#L23-L34
```

The result is then unwrapped by `unwrap_exc_or`, which throws a JVM
`RuntimeException` instead of letting the panic escape. Crucially, if a Java
exception is already pending it does not throw again:

```rust reference title="backend-lib/src/main/rust/utils/exception.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/utils/exception.rs#L24-L45
```

The actual throw constructs a `java/lang/RuntimeException`; if even that fails
it logs rather than re-panicking:

```rust reference title="backend-lib/src/main/rust/utils/exception.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/utils/exception.rs#L53-L66
```

The consequence for a contributor: a Rust-side error becomes a Kotlin
`RuntimeException`, not a crash. Your typesafe wrapper in `sdk-lib` is where
that exception should be caught and turned into a typed result.

### Secret handling at the boundary

A seed arrives as a `ByteArray` (Tier 1). Rust immediately wraps it in a
`secrecy::SecretVec`, which zeroizes on drop:

```rust reference title="backend-lib/src/main/rust/lib.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/lib.rs#L3700-L3705
```

**This protects the Rust copy only.** The Kotlin `ByteArray` that was passed in
is not zeroized (the JVM gives no guarantee), and the SDK keeps seeds and
spending keys in `FirstClassByteArray` without scrubbing. That residue gap is
the out-of-scope row in the homepage threat model; see
[chapter 6](./06-keys-and-derivation.md).

### Network id parsing

A recurring pattern: the network arrives as a `jint`, parsed into a
librustzcash `Network`. `0` is testnet, `1` is mainnet; anything else is an
error, not a silent default:

```rust reference title="backend-lib/src/main/rust/lib.rs"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/backend-lib/src/main/rust/lib.rs#L3678-L3687
```

## 4. Failure modes

- **Descriptor / constructor mismatch.** Reorder a `Jni*` field without
  updating the Rust descriptor and the `.so` calls `new_object` with the wrong
  argument order; at best a wrong-shape exception, at worst a wrong-typed
  field. Caught by: `backend-lib` `JniVotingModelsTest` (asserts constructor
  signatures) and the `androidTest` suite (constructs the objects from Rust).
- **Adding a hard `require` to a `Jni*` class.** A `require` that rejects an
  edge case the Rust side can produce crashes inside `new_object`. Put soft
  validation in the `sdk-lib` typesafe handler instead (`AGENTS.md`). Caught
  by: instrumentation tests, audit.
- **Forgetting `catch_unwind` in a new export.** A new `Java_..._*` that calls
  librustzcash without `catch_unwind` can let a panic unwind across FFI (UB).
  No automated test enforces the wrapper; caught by: code review and the
  pattern of every existing export.
- **Acting on a Rust error as if it were data.** Because errors surface as
  `RuntimeException`, a wrapper that does not catch them will propagate a raw
  runtime crash to the app. Caught by: the typesafe wrapper tests in `sdk-lib`.

## 5. Spec pointers

- [`AGENTS.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/AGENTS.md):
  the JNI/Rust lockstep rule and the `Jni*`-validation guidance, verbatim
  near `AGENTS.md#L90-L103`.
- [JNI specification](https://docs.oracle.com/javase/8/docs/technotes/guides/jni/spec/types.html):
  the type descriptor grammar of Definition 5.2.
- [`secrecy`](https://docs.rs/secrecy) and
  [`zeroize`](https://docs.rs/zeroize): the crates behind `SecretVec`.

## 6. Exercises

1. **Answer in the code.** Give the Rust symbol name the JVM resolves
   `RustBackend.proposeTransfer` to, and the line of its definition. (Answer:
   `Java_cash_z_ecc_android_sdk_internal_jni_RustBackend_proposeTransfer`,
   `lib.rs#L2113`.)
2. **Answer in the code.** When Rust returns `Err(...)` from inside
   `catch_unwind`, what Java type does the app receive, and which function
   constructs it? (Answer: `java/lang/RuntimeException`, built by `throw` in
   `utils/exception.rs#L53-L67`.)
3. **Trace the lockstep.** Open `JniAccount.kt` and count its constructor
   parameters and their types. Then find the `env.new_object` (or
   `encode_*`) call in `lib.rs` that builds a `JniAccount` and confirm the
   descriptor string matches parameter-for-parameter. Write the descriptor you
   would expect. (Hint: search `lib.rs` for the account-encoding helper near
   `encode_usk` at `lib.rs#L384`.)

## 7. Further reading

- [Chapter 12](./12-voting-subsystem.md): the voting backend adds an opaque
  `Long` DB handle, a `Mutex`, and a reentrancy guard on top of this boundary.
