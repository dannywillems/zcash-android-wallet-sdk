---
sidebar_position: 1
title: "Background: light-client wallets and Spend-before-Sync"
description: "Why a Zcash light wallet exists, what a compact block is, why trial decryption is unavoidable, and what Spend-before-Sync changes."
---

# Background: light-client wallets and Spend-before-Sync

## 1. Why this chapter exists

The constants and the control flow in this SDK only make sense once you know
the problem it solves: let a phone hold shielded Zcash without running a full
node and without telling a server which coins are yours. This chapter states
that problem, defines the compact block (the unit the SDK syncs), and explains
why the wallet must trial-decrypt every output and how the Spend-before-Sync
algorithm changes the order of work. By the end you will understand why
[`CompactBlockProcessor`](./08-sync-and-spend-before-sync.md) exists and why
its loop looks the way it does. The SDK's own one-paragraph statement of
Spend-before-Sync is in the
[README](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/README.md).

## 2. Definitions

**Definition 1.1 (full node vs light client).** A _full node_ (`zcashd`,
`zebrad`) downloads and validates every block and holds the entire chain
state. A _light client_ holds only its own keys and the minimum chain data
needed to find its notes and prove spends. This SDK is a light client; it
delegates block production and consensus validation to the network and to the
[lightwalletd](https://github.com/zcash/lightwalletd) server it connects to.

**Definition 1.2 (note).** A shielded payment is a _note_: a tuple
$(\mathsf{addr}, v, \rho, \mathsf{rseed})$ recording a recipient address, a
value $v \in \{0, \dots, 2^{64}-1\}$ zatoshi, and randomness. A note is created
as an _output_ of a transaction and destroyed when _spent_. The note's
existence is published only as a _note commitment_ $\mathsf{cm}$ (a binding,
hiding commitment); the plaintext is encrypted to the recipient.

**Definition 1.3 (nullifier).** Spending a note publishes a _nullifier_
$\mathsf{nf}$, a deterministic function of the note and the spender's key.
$\mathsf{nf}$ is unlinkable to $\mathsf{cm}$ without the spending key, but the
network rejects any transaction whose nullifier already appeared, which
prevents double-spends. The wallet must therefore track both: which $\mathsf{cm}$
are its notes, and which $\mathsf{nf}$ have been spent.

**Definition 1.4 (compact block).** A _compact block_ is the subset of a
block's data sufficient for a wallet to (1) detect a payment to its shielded
addresses, (2) detect a spend of its notes, and (3) update its witnesses. It
omits proofs, signatures, and full ciphertexts. This is the wire type the SDK
downloads:

```protobuf reference title="lightwallet-client-lib/src/main/proto/compact_formats.proto"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/proto/compact_formats.proto#L24-L33
```

Each transaction in the block is reduced to its shielded essentials: the
nullifiers it spends and the commitments plus the first 52 bytes of ciphertext
it creates.

```protobuf reference title="lightwallet-client-lib/src/main/proto/compact_formats.proto"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/proto/compact_formats.proto#L38-L55
```

For Orchard, the per-action compact form carries exactly the nullifier, the
commitment x-coordinate $\mathsf{cmx}$, the ephemeral key, and a 52-byte
ciphertext prefix:

```protobuf reference title="lightwallet-client-lib/src/main/proto/compact_formats.proto"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/proto/compact_formats.proto#L76-L81
```

**Definition 1.5 (trial decryption).** Because a note's recipient is hidden,
the wallet cannot ask "which outputs are mine?". It must attempt decryption of
**every** shielded output with its incoming viewing key; the 52-byte prefix is
enough to test a candidate and recover the note plaintext on a match. This is
the dominant cost of syncing and the reason a compact block keeps the
ciphertext prefix. (See Zcash Protocol Specification section 4.19 and 5.4.2 on
note decryption.)

**Definition 1.6 (note commitment tree and anchor).** All note commitments are
appended to an append-only Merkle tree (one per shielded pool). A spend proves,
in zero knowledge, that its note's $\mathsf{cm}$ is in the tree at some past
root, the _anchor_. The wallet must maintain an _incremental witness_ (the
authentication path) for each of its unspent notes, updating it as new
commitments are appended. Losing or corrupting a witness means the wallet
cannot spend that note.

## 3. The code: the light-client protocol

The wallet syncs by streaming compact blocks from lightwalletd over gRPC and
running the three detections of Definition 1.4 locally. The gRPC surface that
makes this possible is the `CompactTxStreamer` service:

```protobuf reference title="lightwallet-client-lib/src/main/proto/service.proto"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/lightwallet-client-lib/src/main/proto/service.proto#L157-L172
```

The two calls that carry the bulk are `GetBlockRange` (stream compact blocks)
and, for Spend-before-Sync, `GetSubtreeRoots` plus `GetTreeState`. The full
client is the subject of
[chapter 7](./07-lightwalletd-grpc-client.md).

**The privacy property.** The server sees that *someone* asked for a range of
blocks; it does not learn which outputs decrypted, because decryption is local.
This is the entire point: the wallet trades bandwidth and CPU (download and
trial-decrypt everything) for not revealing its addresses. The SDK never sends
a viewing key or address to the server during sync.

## 4. Linear sync and the problem Spend-before-Sync solves

**Definition 1.7 (linear sync).** The historical algorithm scans blocks in
strict height order from the wallet birthday to the chain tip. Witnesses are
built as commitments are appended, so by the time scanning reaches the tip the
wallet has correct witnesses and a correct spendable balance.

The cost: a wallet with an old birthday cannot show a spendable balance until
the *entire* range is scanned, which can take a long time on a phone. Yet most
of a user's spendable value is usually in recent notes.

**Definition 1.8 (Spend-before-Sync, SBS).** SBS reorders the work. Using the
note commitment _subtree roots_ (fetched via `GetSubtreeRoots`) and tree states
at range boundaries (`GetTreeState`), the wallet can compute correct witnesses
for a recent range **without** having scanned everything below it. The Rust
core therefore suggests scan ranges in a priority order (verify the tip region
first), so the wallet discovers recent spendable notes early and can spend them
before the full history is scanned. The SDK README states this directly:

```text reference title="README.md"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/README.md#L56-L60
```

The mechanism (subtree roots, suggested scan ranges, priority verification,
out-of-order scanning, and reorg handling) is implemented in
[`CompactBlockProcessor`](./08-sync-and-spend-before-sync.md) and the Rust
`zcash_client_backend`. This chapter only fixes the vocabulary; chapter 8 walks
the loop.

## 5. Spec pointers

- [Zcash Protocol Specification](https://zips.z.cash/protocol/protocol.pdf),
  section 3 (notes, nullifiers, commitments) and 4 (the shielded protocols):
  the definitions of note, commitment, and nullifier this chapter abbreviates.
- Section 5.4 (in-band secret distribution / note encryption): why trial
  decryption is required and what the 52-byte ciphertext prefix is.
- [ZIP 307: Light Client Protocol](https://zips.z.cash/zip-0307): the
  light-client design lightwalletd and this SDK implement.
- [lightwalletd](https://github.com/zcash/lightwalletd): the server that serves
  compact blocks; the `CompactTxStreamer` service this SDK consumes.

## 6. Exercises

1. **Answer in the code.** A compact block drops proofs and signatures but
   keeps a 52-byte ciphertext prefix per output. Open
   `compact_formats.proto` and state which field of `CompactOrchardAction`
   carries that prefix and how long the comment says it is. (Answer:
   `compact_formats.proto#L76-L81`.)
2. **Answer in the code.** Find the two `CompactTxStreamer` RPCs that
   Spend-before-Sync depends on for witness reconstruction without full
   scanning. (Hint: search `service.proto` for `Subtree` and `TreeState`;
   answer near `service.proto#L198-L203`.)
3. **Reason about the trade-off.** Trial decryption is $O(\text{outputs in
   range})$ regardless of how many are yours. Write two or three sentences
   explaining why the server cannot pre-filter outputs for the wallet without
   breaking the privacy property of Definition 1.5. Check your answer against
   the comment block atop `CompactBlock` in `compact_formats.proto#L20-L23`.

## 7. Further reading

- The `orchard` and `sapling-crypto` onboarding courses, for the commitment,
  nullifier, and note-encryption constructions this chapter treats as given.
- [ZIP 224 (Orchard)](https://zips.z.cash/zip-0224) and
  [ZIP 225 (v5 transaction format)](https://zips.z.cash/zip-0225) for the
  on-chain shapes the compact formats summarise.
