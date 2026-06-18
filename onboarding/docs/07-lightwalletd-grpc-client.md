---
sidebar_position: 7
title: "The lightwalletd gRPC client"
description: "lightwallet-client-lib: the CompactTxStreamer service, the LightWalletClient interface, streaming flows, the Unsafe wire models, and the Response failure taxonomy."
---

# The lightwalletd gRPC client

## 1. Why this chapter exists

The wallet's only window onto the chain is a gRPC connection to a lightwalletd
server it does not trust. `lightwallet-client-lib` is that window. To add or
change a server interaction, or to handle a new failure correctly, you need to
know the service surface, how the Kotlin client maps streaming RPCs to Kotlin
`Flow`s, why every response is wrapped in an `Unsafe` type, and how transport
errors are classified. This chapter covers all four.

## 2. Definitions

**Definition 7.1 (the service).** lightwalletd exposes `CompactTxStreamer`. The
calls the SDK uses most: `GetLatestBlock`, `GetBlockRange` (streams compact
blocks), `SendTransaction`, `GetTreeState`, `GetSubtreeRoots` (for
Spend-before-Sync), and `GetAddressUtxos`. The contract:

```protobuf reference title="lightwallet-client-lib/src/main/proto/service.proto"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/proto/service.proto#L157-L211
```

**Definition 7.2 (`Response<T>`).** Every client call returns a `Response<T>`,
a sealed interface with one success case and a tree of typed failure cases. The
client never throws a raw gRPC exception to its caller:

```kotlin reference title="lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/model/Response.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/model/Response.kt#L3-L40
```

**Definition 7.3 (`Unsafe` wire model).** The element type `T` of a response is
always a Tier-4 `Unsafe` value ([chapter 4](./04-data-model.md)): decoded from
protobuf but unvalidated. The type system makes the lack of validation visible
in the name.

## 3. The code

### The client interface and construction

`LightWalletClient` is the public surface; `new(...)` is the factory that
builds the channel-backed implementation:

```kotlin reference title="lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/LightWalletClient.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/LightWalletClient.kt#L10-L23
```

### Streaming maps to Flow

A server-streaming RPC (`GetBlockRange`) becomes a Kotlin `Flow<Response<...>>`.
The implementation builds a stub with a streaming timeout and emits each
compact block as it arrives, wrapping transport errors as `Response.Failure`:

```kotlin reference title="lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/internal/LightWalletClientImpl.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/internal/LightWalletClientImpl.kt#L66-L87
```

A unary RPC (`SendTransaction`) is a `suspend fun` returning a single
`Response`:

```kotlin reference title="lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/internal/LightWalletClientImpl.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/internal/LightWalletClientImpl.kt#L128-L153
```

### Classifying transport errors

A thrown gRPC `StatusException` is mapped to a typed `Response.Failure` by
`GrpcStatusResolver`, so the rest of the SDK reasons about `Unavailable`,
`DeadlineExceeded`, `NotFound`, and so on, never about raw status codes:

```kotlin reference title="lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/internal/GrpcStatusResolver.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/internal/GrpcStatusResolver.kt#L10-L16
```

The connection-level failures (no internet, Tor failure) and server-level
failures (`Aborted`, `Unavailable`, ...) carry distinct codes so the sync loop
can decide whether to retry or surface a disconnect:

```kotlin reference title="lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/model/Response.kt"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/java/co/electriccoin/lightwallet/client/model/Response.kt#L98-L113
```

## 4. Failure modes

- **Treating an `Unsafe` block as trusted.** A `CompactBlockUnsafe` from the
  stream may be from a malicious or forked server; it is only ever fed to the
  Rust scanner, never acted on directly. Caught by: the scanner's commitment
  checks (librustzcash); `lightwallet-client-lib` unit tests cover the mapping
  only.
- **Throwing instead of returning `Response.Failure`.** A new client method
  that lets a gRPC exception propagate breaks the contract that the SDK reasons
  in `Response` values. Route exceptions through `GrpcStatusResolver`. Caught
  by: `lightwallet-client-lib` unit tests on `Response` mapping.
- **Wrong timeout for a streaming call.** Using the single-request timeout on a
  long block-range stream truncates valid syncs. Use the streaming timeout (as
  `getBlockRange` does). Caught by: no unit test; integration / darkside.
- **Leaking the channel.** Each endpoint submission creates a client that must
  be disposed; failing to dispose leaks connections. Caught by: the submitter
  disposes in a `NonCancellable` block ([chapter 10](./10-transactions.md));
  audit-only otherwise.

## 5. Spec pointers

- [`service.proto`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/proto/service.proto):
  the authoritative `CompactTxStreamer` contract.
- [lightwalletd](https://github.com/zcash/lightwalletd): the server
  implementing the service.
- [ZIP 307: Light Client Protocol](https://zips.z.cash/zip-0307): the design
  the service realises.
- [gRPC status codes](https://grpc.io/docs/guides/status-codes/): the codes
  `GrpcStatusResolver` maps.

## 6. Exercises

1. **Answer in the code.** Which `CompactTxStreamer` RPC does
   `LightWalletClientImpl.getBlockRange` call, and why is its result a `Flow`
   rather than a `suspend fun`? (Answer: `GetBlockRange`, a server-streaming
   RPC, so the result is a stream; `LightWalletClientImpl.kt#L66-L87`.)
2. **Answer in the code.** Which gRPC status code maps to
   `Response.Failure.Server.Unavailable`, and where? (Answer:
   `Status.Code.UNAVAILABLE`, in `GrpcStatusResolver.kt#L64`.)
3. **Modify and test.** Add a `lightwallet-client-lib` unit test that feeds a
   synthesised `StatusException` with `DEADLINE_EXCEEDED` into
   `GrpcStatusResolver.resolveFailureFromStatus` and asserts the result is the
   `DeadlineExceeded` failure type. Run
   `./gradlew :lightwallet-client-lib:test`.

## 7. Further reading

- [Chapter 8](./08-sync-and-spend-before-sync.md): how `CompactBlockProcessor`
  consumes these flows and decides when a failure is fatal vs retryable.
