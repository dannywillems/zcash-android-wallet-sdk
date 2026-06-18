# Discovery notes

Ground truth for the onboarding course. Chapter selection is derived from
this file. Not part of the built site (lives outside `docs/`).

## Pin

- Upstream repo: `zcash/zcash-android-wallet-sdk`
- Pinned commit (every source embed resolves against this SHA):
  `0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985` (branch `main` HEAD at build time)
- Rationale: the active development hot-spot is the Rust `voting/*` subsystem
  plus its Kotlin/JNI wrappers. Those files post-date the latest release tag
  `v2.5.1` (`fa94f3e8003d63efcd1e6730046c0d4eb87d7d46`), so pinning to the tag
  would 404 on every voting embed. Pinning to the `main` HEAD SHA makes every
  reference resolve. `LIBRARY_VERSION=2.5.1` in `gradle.properties`.

## Pages deployment

- Host account: `dannywillems` (fork). Site URL:
  `https://dannywillems.github.io/zcash-android-wallet-sdk/`.
- `editUrl` and the navbar "Course source" link point to the `onboarding`
  branch on the fork. Source embeds point to the upstream `zcash` repo at the
  pinned SHA.

## Toolchain

- Kotlin + Android (Gradle multi-module) and Rust (one crate, `backend-lib`).
- Rust: `1.92.0` (`rust-toolchain.toml`), Android targets armv7/aarch64/i686/
  x86_64-linux-android.
- JDK 17 or 21 (AGP 8.13.2 does not support JDK 25+). Android NDK
  `27.0.12077973`. min SDK 27, target/compile SDK 36. Kotlin per
  `gradle.properties`.
- Build entry points: root `Makefile` (wraps `./gradlew`),
  `scripts/ci-local.sh` (mirrors CI stages locally).

## Module graph (Gradle)

```
backend-lib ---------> sdk-lib ---------> demo-app
lightwallet-client-lib -> sdk-lib -> sdk-incubator-lib -> demo-app
                         sdk-lib -> darkside-test-lib
```

- `backend-lib`: JNI + Rust. Owns `src/main/rust/*` (the only Rust), the
  `RustBackend`/`VotingRustBackend` native classes, and all `Jni*` models.
- `sdk-lib`: the public SDK. `Synchronizer`, `SdkSynchronizer`,
  `CompactBlockProcessor`, `DerivationTool`, transaction managers, typesafe
  backends, checkpoints, SDK model types.
- `lightwallet-client-lib`: gRPC client for lightwalletd; protobuf + `*Unsafe`
  models + `Response<T>`.
- `sdk-incubator-lib`: pre-stable APIs (`SeedPhrase`, `PersistableWallet`,
  `WalletAddress`).
- `darkside-test-lib`: integration tests against a localhost lightwalletd in
  darkside mode (not in the default test suite).
- `demo-app`, `demo-app-benchmark-test`: sample app + macrobenchmark.

## Rust crate dependencies (backend-lib/Cargo.toml)

librustzcash stack: `zcash_client_backend` 0.22, `zcash_client_sqlite` 0.20.2,
`zcash_primitives` 0.27, `zcash_proofs` 0.27, `zcash_protocol` 0.8,
`zcash_keys`/`zcash_address` 0.11, `zcash_transparent` 0.7, `sapling-crypto`
0.7, `orchard` 0.13.1 (with `unstable-voting-circuits`), `pczt` 0.6,
`zcash_note_encryption` 0.4.1, `zcash_script` 0.4, `zip32` 0.2,
`incrementalmerkletree` 0.8. Voting: `zcash_voting` 0.10.1. Infra: `jni` 0.21,
`rusqlite` 0.37, `secrecy` 0.8, `prost` 0.14, `rayon`, Tor (`tor-rtcompat`),
tracing.

## PR compliance gate (surface verbatim in the contribution chapter)

From `CONTRIBUTING.md` and `AGENTS.md`:

1. Every PR MUST reference an existing Issue. "PRs not associated with an
   Issue will be closed."
2. Commit title format: `[#<issue_number>] <descriptive title>`. AGENTS.md
   also documents ticket-prefixed messages like `MOB-1100: ...`. First line
   <= 72 chars.
3. Developer's Certificate of Origin (DCO) sign-off required.
4. All enhancements and bug fixes must be documented in `CHANGELOG.md`.
5. detekt + ktlint are strict and blocking (`detektAll` catches MaxLineLength,
   ReturnCount, LongParameterList).
6. API changes should bump `LIBRARY_VERSION` (continuous snapshot deploy).
7. Squash-merge is the norm; maintainers avoid merge commits.
8. JNI/Rust changes must update both sides in lockstep (`Jni*` JVM signatures
   must match Rust `env.new_object` descriptors).

Note (AGENTS.md): branch protection does NOT require CI green before merge,
and `pull-request.yml` does not run on push to `main`, so broken states on
`main` are invisible until a fresh PR rebases onto them (MOB-987, MOB-1100).
Run `scripts/ci-local.sh` before pushing.

## CI graph (.github/workflows/pull-request.yml)

Jobs: validate_gradle_wrapper, check_properties, static_analysis_detekt,
static_analysis_ktlint, static_analysis_android_lint, test_android_modules_unit,
test_android_modules_wtf (emulator.wtf, paid), test_android_modules_ftl
(Firebase, fork PRs skipped), demo_app_release_build, test_robo_demo_app
(disabled). Local mirror: `scripts/ci-local.sh {fast,quick,full}`.

Snapshot deploy on merge to `main` (deploy-snapshot.yml), manual release
deploy (deploy-release.yml), both to Maven Central.

## Hot files (last 6 months, by change count)

1. backend-lib/src/main/rust/voting/helpers.rs (41)
2. backend-lib/.../jni/VotingRustBackendTest.kt (34)
3. backend-lib/Cargo.toml (32)
4. sdk-lib/.../internal/TypesafeVotingBackendImpl.kt (29)
5. backend-lib/Cargo.lock (28)
6. backend-lib/.../jni/VotingRustBackend.kt (27)
7. sdk-lib/.../internal/TypesafeVotingBackend.kt (22), CHANGELOG.md (22)
8. backend-lib/src/main/rust/voting/notes.rs (20)
9. sdk-lib/.../SdkSynchronizer.kt (19)
10. backend-lib/src/main/rust/voting.rs (18)

The voting subsystem dominates current development.

## Canonical references

- Zcash Protocol Specification: https://zips.z.cash/protocol/protocol.pdf
- ZIPs: https://zips.z.cash (notably ZIP 32 HD derivation, ZIP 316 Unified
  Addresses/keys, ZIP 317 fees, ZIP 321 payment URIs, ZIP 325 account
  metadata keys)
- Wallet threat model:
  https://zcash.readthedocs.io/en/latest/rtd_pages/wallet_threat_model.html
- librustzcash: https://github.com/zcash/librustzcash
- lightwalletd: https://github.com/zcash/lightwalletd

## npm audit status (build toolchain)

`npm audit` reports **0 vulnerabilities**.

Background: a fresh install of Docusaurus 3.10.1 surfaced one advisory,
js-yaml quadratic-complexity DoS in merge-key handling (GHSA-h67p-54hq-rp68),
pulled in transitively as `gray-matter@4.0.3 -> js-yaml@3.14.2`. The patched
js-yaml is 4.2.0, but gray-matter 4.0.3 (its latest release) calls js-yaml's
`safeLoad`/`safeDump`, which were removed in js-yaml 4.x, so a bare 4.2.0
override breaks the build at module load. No patched 3.x exists.

Fix applied:

1. `overrides` in package.json forces `js-yaml` to `^4.2.0` everywhere (this is
   the only copy that was old; the rest of the tree already used 4.2.0).
2. `gray-matter@4.0.3` is patched via `patch-package` (committed at
   `patches/gray-matter+4.0.3.patch`) to call `yaml.load`/`yaml.dump` instead
   of the removed `safeLoad`/`safeDump`. In js-yaml 4.x, `load` is the safe
   default loader, so the patch preserves the original safe-schema behaviour.
3. A `postinstall: patch-package` script in package.json reapplies the patch on
   every `npm install` / `npm ci`, including in the GitHub Actions build job.
   This `postinstall` hook is the one package.json script in the course (the
   makefile-only convention is kept for all task scripts); it is required for
   patch application in CI.

`overrides` also force patched `serialize-javascript` and `uuid` defensively.

Verified: `patch-package` reapplies the patch from the committed patch file on
a clean tree, `npm audit` reports 0, and `npx docusaurus build` is clean.

## Course deviations from the skill default

- No study-plan chapter (explicit user instruction).
