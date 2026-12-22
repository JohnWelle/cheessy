# Development and pull request workflow

This document describes the branch and pull request workflow for Cheessy. It is intended to be the shared source of truth for both maintainers and AI-assisted development, so that context drift does not silently change the process.

## Core rules

1. **Keep exactly one feature pull request open at a time.**
2. **Every feature branch starts from the current `main`.** Do not stack feature branches or base a new feature on another feature branch.
3. **Finish the current change before starting the next one.** If the current PR exposes a bug or unfinished work, fix that first rather than opening a parallel PR.
4. **Use squash merges into `main`.**
5. **Verify branch ancestry and the resulting diff explicitly.** The checks below are required even when the workflow appears straightforward.

The goal is a simple, linear feature workflow with explicit checks in place of local Git hooks.

## Starting a change

Before creating a branch:

1. Fetch the latest repository state.
2. Inspect the current `main` head and confirm there are no other open feature PRs.
3. Create the feature branch directly from that exact `main` commit.
4. Give the branch and PR a focused name describing one coherent change.

Do not create a branch from another feature branch, an old local checkout, or a PR head. Do not start a second feature while the current PR is still open.

## Working on the feature

- Keep commits focused and explain their purpose in the commit message.
- Push changes to the existing feature branch and update its existing PR.
- Do not create another PR to work around an unfinished or failing PR.
- If a Vercel Preview needs to be redeployed after an environment-variable change, push a useful, relevant change to the active feature branch if a new commit is needed. Avoid meaningless commits solely to trigger deployment.
- Keep secrets out of source, logs, PR descriptions, and diagnostic reports.

## Checks before opening or updating a PR

Before opening a PR, and again before merging it:

### 1. Confirm the base and ancestry

- The PR base must be `main`.
- Compare the feature branch against the current `main` head.
- Confirm the current `main` commit is an ancestor of the feature branch.
- Confirm the branch is not unexpectedly behind `main`.

A normal feature branch should contain the current `main` head in its ancestry. A comparison should therefore report zero commits behind. If it does not, stop and investigate; do not assume the discrepancy is harmless.

### 2. Inspect the actual change

- Review the complete PR diff against `main`, not just the list of commits.
- Check for unrelated files, accidental generated files, secrets, debug leftovers, and changes that belong to another feature.
- Verify that all intended commits and changes are present.
- If the branch was ever based on another branch, explicitly compare its commits and file changes with that branch and with `main`. Do not infer inclusion from PR numbering or apparent stacking.

### 3. Verify automated checks

- Confirm the required GitHub Actions checks have completed successfully.
- Confirm the Vercel Preview deployment has completed successfully.
- Open or otherwise verify the Preview when the change affects runtime behaviour or UI.
- A pending check is not a passing check. Do not merge while relevant checks are still running.
- Investigate failures rather than bypassing them. Do not merge unfinished, broken, or known-buggy changes merely to move on.

## If main changes while a PR is open

The one-PR-at-a-time rule should make this unusual, but it can happen through an external or administrative merge.

1. Fetch the latest `main` and inspect what changed.
2. Compare the active feature branch with the new `main`.
3. Determine whether the feature branch is missing commits or changes from `main`.
4. Bring the latest `main` into the feature branch when needed, preferably with a normal merge so the integration is explicit and existing branch history is preserved.
5. Resolve conflicts deliberately. Review the resulting diff to ensure both the feature and the main-branch changes remain intact.
6. Re-run the full PR checks and repeat the ancestry and diff checks.

Do not force-push or rewrite shared branch history as a shortcut. If a branch is unexpectedly behind, stop and establish why before changing it.

## Squash-merge ancestry

Squash merging creates a new commit on `main`; it does not preserve the original feature branch's individual commit ancestry.

Consequently, a branch created from an earlier feature branch can show an apparent missing commit or a non-ancestor relationship after that earlier PR is squash-merged. The resulting source changes may be present even though the original commit SHA is not an ancestor of `main`.

This is one reason feature branches must start from current `main`, not from other feature branches.

If this situation is encountered:

- Compare the actual file diff and source changes, not only commit counts.
- Identify the squash commit and the original commits it replaced.
- Check whether any real changes are missing or duplicated.
- Integrate current `main` explicitly and verify the resulting tree and PR diff.
- Never declare the branch safe merely because it was supposedly stacked on another PR.

## Merging and cleanup

Once the PR is ready:

1. Reconfirm that it targets `main`.
2. Reconfirm that the latest `main` head is contained in the feature branch's ancestry (or that any divergence has been investigated and resolved).
3. Review the final diff against `main`.
4. Confirm required CI and Preview checks are green.
5. Squash-merge the PR.
6. Verify that the PR is marked merged and record the resulting merge commit SHA.
7. Verify that the expected changes are now present on `main`.
8. Delete the feature branch.
9. Only then create the next feature branch, starting from the updated `main`.

After a squash merge, do not expect the feature branch's original commit SHAs to appear in `main`. Verify the merged content and squash commit instead.

## AI-assisted repository work

When an AI assistant works on this repository, it must:

- Read this document before creating, retargeting, merging, or closing PRs.
- Inspect live GitHub state rather than relying on remembered branch names, PR numbers, or previous chat summaries.
- Report observed facts separately from assumptions.
- Verify branch heads, base refs, ancestry, diffs, and checks before taking repository actions.
- Preserve the one-open-PR rule.
- Avoid force pushes, destructive history changes, or merging around failing checks.
- State clearly when a check is pending, unavailable, or not independently verified.
- After repository changes, report the exact PR/branch state and relevant commit SHA.

If repository state conflicts with this document, stop and explain the discrepancy before making a potentially destructive change. Update this document deliberately when the agreed workflow changes.

## Quick checklist

- [ ] No other feature PR is open.
- [ ] Feature branch was created from current `main`.
- [ ] PR targets `main`.
- [ ] Current `main` is an ancestor of the feature branch; no unexplained commits behind.
- [ ] Full diff reviewed; no missing, unrelated, or accidental changes.
- [ ] Tests and required CI checks pass.
- [ ] Vercel Preview deployment succeeds and relevant behaviour is verified.
- [ ] PR is squash-merged.
- [ ] Merged changes are verified on `main`.
- [ ] Feature branch is deleted before the next feature begins.
