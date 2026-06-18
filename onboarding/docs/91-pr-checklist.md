---
sidebar_position: 91
title: "Reference: PR checklist"
description: "The pre-push checklist mirroring CONTRIBUTING.md and AGENTS.md: issue, commit format, DCO, changelog, lint, version bump."
---

# Reference: PR checklist

## 1. Why this page exists

A PR that ignores the compliance gate is closed regardless of its code quality
([chapter 3](./03-build-and-contribution-loop.md)). This is the pre-push list.

## 2. Before you write code

- [ ] An **Issue exists** for the change. PRs with no associated Issue are
      closed (`CONTRIBUTING.md`).
- [ ] You created your branch from an up-to-date `main`
      (`AGENTS.md` worktree guidance).

## 3. Before you push

- [ ] **Commit title** is `[#<issue>] <description>` (or `MOB-####: ...` for
      tracked work), first line <= 72 chars.
- [ ] **Commit body** explains the why, not just the what.
- [ ] **DCO sign-off**: every commit has `Signed-off-by:` (`git commit -s`).
- [ ] **CHANGELOG.md** updated, in its own dedicated commit if your workflow
      separates it.
- [ ] **`./scripts/ci-local.sh fast`** passes (detekt + ktlint; blocking).
- [ ] **`./scripts/ci-local.sh quick`** passes if you changed logic.
- [ ] **`./scripts/ci-local.sh full`** passes if you touched a new public API,
      a new module, or the **JNI/Rust boundary** ([chapter 5](./05-jni-rust-boundary.md)).
- [ ] If you changed a `Jni*` class **and** its Rust counterpart, both sides
      moved in **lockstep** (Invariant 5.3).
- [ ] If you changed the **public API**, you bumped `LIBRARY_VERSION` in
      `gradle.properties`.
- [ ] If you added/bumped a **Maven dependency**, you regenerated the Gradle
      **lockfiles** ([chapter 13](./13-dependencies-and-build-integrity.md)).
- [ ] A **test exists at the right tier** for your change
      ([chapter 14](./14-testing.md)).

## 4. Remember about `main`

Branch protection does **not** require CI green before merge, and
`pull-request.yml` does not run on push to `main`. Do not assume `main` is
green; rebase and run `ci-local.sh` (`AGENTS.md`,
[chapter 3](./03-build-and-contribution-loop.md)).

## 5. Spec pointers

- [`CONTRIBUTING.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/CONTRIBUTING.md):
  the authoritative PR, commit, and DCO rules.
- [`AGENTS.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/AGENTS.md):
  pre-push validation, stage selection, and the `main`-can-be-broken warning.
- [`docs/CODE_REVIEW_GUIDELINES.md`](https://github.com/zcash/zcash-android-wallet-sdk/blob/0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985/docs/CODE_REVIEW_GUIDELINES.md):
  what reviewers check.

## 6. Exercises

1. Take a trivial change and produce a commit that satisfies every box in
   section 3 (title, body, sign-off, changelog entry). Verify with
   `git log --format='%s%n%b'` and `git log --format='%(trailers:key=Signed-off-by)'`.
2. Run `./scripts/ci-local.sh fast`, confirm green, and only then consider the
   PR pushable.
