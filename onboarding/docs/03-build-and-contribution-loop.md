---
sidebar_position: 3
title: "Build, test, and the contribution loop"
description: "Toolchain setup, the local CI mirror, the strict PR compliance gate, and what a mergeable pull request looks like."
---

# Build, test, and the contribution loop

## 1. Why this chapter exists

This is the chapter that actually unlocks contribution. It tells you how to set
up the Kotlin + Rust toolchain, how to run the exact checks CI runs (locally,
before you push), and the **compliance gate your PR must pass or it is closed**.
Read the gate first; a technically perfect PR that ignores it gets rejected.

## 2. Definitions: the PR compliance gate (read this first)

These rules come from
[`CONTRIBUTING.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/CONTRIBUTING.md)
and
[`AGENTS.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/AGENTS.md).
They are not advisory.

**Rule 3.1 (an Issue is mandatory).** Every PR must reference an existing
Issue. The rule, verbatim:

```text reference title="CONTRIBUTING.md"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/CONTRIBUTING.md#L52-L69
```

**Rule 3.2 (commit title format).** The first line of the commit is
`[#<issue_number>] <descriptive title>`, optionally with the PR number in
parentheses:

```text reference title="CONTRIBUTING.md"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/CONTRIBUTING.md#L113-L121
```

`AGENTS.md` notes that ticket-prefixed messages (`MOB-1100: ...`) are also used
for tracked work, and asks for the first line under 72 characters.

**Rule 3.3 (DCO sign-off).** By contributing you certify the Developer's
Certificate of Origin. Sign commits with `git commit -s`.

```text reference title="CONTRIBUTING.md"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/CONTRIBUTING.md#L165-L189
```

**Rule 3.4 (CHANGELOG).** All enhancements and bug fixes are documented in
[`CHANGELOG.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/CHANGELOG.md).

**Rule 3.5 (lint is blocking).** detekt and ktlint must pass. `detektAll`
enforces `MaxLineLength`, `ReturnCount`, `LongParameterList` and similar; these
are not visible from a plain `./gradlew build`.

**Rule 3.6 (version bump on API change).** Because snapshots deploy
continuously on merge to `main`, a PR with public API changes should bump
`LIBRARY_VERSION` in `gradle.properties`, and each PR should be independently
stable (gate unstable work behind a flag).

**Warning 3.7 (`main` can be broken).** Branch protection does **not** require
CI to be green before merge, and `pull-request.yml` does not run on push to
`main`, so a broken `main` is invisible until a fresh PR rebases onto it. Run
the local CI mirror before you push so you do not inherit or add to a broken
state. This is stated in `AGENTS.md`:

```text reference title="AGENTS.md"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/AGENTS.md#L55-L60
```

## 3. The code: toolchain, build, and CI

**Definition 3.8 (toolchain).** Building requires JDK 17 or 21 (AGP 8.13.2
rejects JDK 25+), the Android SDK + NDK `27.0.12077973`, and Rust `1.92.0` with
the four Android targets. The Rust toolchain is pinned:

```toml reference title="rust-toolchain.toml"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/rust-toolchain.toml#L1-L8
```

The full setup walkthrough is
[`docs/Setup.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Setup.md).
The build is driven directly through the Gradle wrapper (`./gradlew`); there is
no Makefile in the repository. Common tasks map to wrapper tasks: `./gradlew
assemble` to build, `./gradlew test` for unit tests, `./gradlew ktlint` and
`./gradlew detektAll` for the style gates. Make sure `JAVA_HOME` points at a JDK
17 or 21 install before invoking it.

### The local CI mirror

CI on this repo is slow (20-25 minutes) and uses a paid service
(emulator.wtf). `scripts/ci-local.sh` reproduces the runnable jobs in staged
order so you catch failures before spending CI minutes:

```bash reference title="scripts/ci-local.sh"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/scripts/ci-local.sh#L42-L85
```

The stage-to-CI-job mapping and "which stage for which change" table are in
`AGENTS.md`:

```text reference title="AGENTS.md"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/AGENTS.md#L44-L51
```

Rule of thumb: `fast` (detekt + ktlint) for style/doc, `quick` (+ unit tests)
for logic, `full` (+ instrumentation) for anything touching a new public API,
a new module, or the JNI/Rust boundary.

### What CI itself runs

The PR workflow's jobs are `validate_gradle_wrapper`, `check_properties`,
`static_analysis_detekt`, `static_analysis_ktlint`, `static_analysis_android_lint`,
`test_android_modules_unit`, `test_android_modules_wtf` (emulator.wtf, only if
the API key secret exists), `test_android_modules_ftl` (Firebase, skipped for
fork PRs), and `demo_app_release_build`:

```yaml reference title=".github/workflows/pull-request.yml"
https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/.github/workflows/pull-request.yml#L24-L35
```

Two things to note for fork contributors: the instrumentation jobs are gated on
secrets you will not have, so they no-op on your fork's CI; and the workflow
ignores pure-`docs/**` and README changes (`paths-ignore`), so doc-only PRs
skip the heavy jobs entirely.

## 4. Failure modes

- **Pushing without `ci-local.sh fast`.** detekt/ktlint failures are the most
  common avoidable CI red. Caught by: `scripts/ci-local.sh fast`.
- **Opening a PR with no Issue.** Closed on sight per Rule 3.1. No automated
  check; enforced by maintainers.
- **Unsigned commits.** The DCO check (Rule 3.3) fails the PR. Caught by: the
  DCO bot on the PR; locally, verify with `git log --show-signature` is not it,
  use `git commit -s` and check the `Signed-off-by:` trailer.
- **Editing a `Jni*` class without rebuilding the `.so`.** A local Gradle build
  rebuilds Rust, but if you skip the instrumentation stage you will not see the
  runtime mismatch. Caught by: `scripts/ci-local.sh full` (stage 6).

## 5. Spec pointers

- [`docs/Setup.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/Setup.md):
  full environment setup, including NDK install and device configuration.
- [`docs/CI.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/CI.md):
  the CI/secrets/deploy model.
- [`docs/CODE_REVIEW_GUIDELINES.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/CODE_REVIEW_GUIDELINES.md):
  what reviewers look for.

## 6. Exercises

1. **Run the gate.** From a clean checkout, run `./scripts/ci-local.sh fast`.
   It should pass on an unmodified tree. Introduce a line longer than the
   detekt `MaxLineLength` in any `.kt` file, re-run, and confirm `detektAll`
   fails. Revert.
2. **Answer in the code.** Which `pull-request.yml` job is gated on the
   emulator.wtf secret, and what does CI substitute when that secret is
   absent on a fork? (Answer: `test_android_modules_wtf`; the local mirror
   substitutes `pixel2TargetDebugAndroidTest`, per `scripts/ci-local.sh#L67-L76`
   and `AGENTS.md`.)
3. **Build a mergeable commit.** Pick any open `good first issue`, make a
   trivial change, and craft the commit so that it satisfies Rules 3.1-3.4:
   title `[#<n>] ...`, a body, `Signed-off-by:`, and a `CHANGELOG.md` entry in
   its own commit. Run `./scripts/ci-local.sh quick`. Do not push; the goal is
   to produce a commit that *would* pass the gate.

## 7. Further reading

- [The PR checklist](./91-pr-checklist.md) reference page collapses this
  chapter into a pre-push list.
- [The cheat sheet](./90-cheat-sheet.md) lists every command with its `./gradlew`
  and `ci-local.sh` equivalent.
