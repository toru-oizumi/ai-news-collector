# Repository development contract

This repository has a TypeScript collector and a separate Astro/Worker package.
Read the relevant code and [development gates](docs/development-gates.md) before editing.

## Scope

- Keep changes within the user's authorized task and this personal repository.
- Use a review branch based on `develop`; do not merge directly or write to forks.
- Preserve original source URLs, meaningful anchors, explicit publication dates
  (unknown is `null`) and observation timestamps. Never treat a failed fetch as a
  duplicate or an empty successful collection.
- Preserve queues and checkpoints. Do not migrate/delete old backlogs, stop/resume
  schedules, invoke production workflows or send notifications as a development step.
- Keys, billing, Notion, morning edition, newsroom and Vault operations are outside
  this change. Never load credentials for tests or call models to validate fixtures.
- Toolchain/CI changes must preserve operational triggers and approval conditions.
  Keep dependency updates separate from feature commits and explain major changes.
- Never weaken tests, suppress failures, raise audit thresholds, bypass hook trust,
  use `--no-verify`, or change global hooks/config to make a gate pass.

## Three verification stages

1. After edits run `npm run verify:early` (alias of `npm run verify -- --changed`).
   The repo-local Codex `PostToolUse` hook calls this same entry when supported and
   trusted by the user. Cloud orchestration may not execute local command hooks;
   run the command explicitly there. Do not auto-trust hooks.
2. Install this checkout's Git hook with `npm run hooks:install`. The pre-commit hook
   checks an isolated snapshot of the exact Git index, not unstaged working fixes.
   It blocks the commit on failure and leaves the index unchanged.
3. Before review run `npm run verify` and `npm run verify -- --online`. CI always runs
   the latter on pushes and PRs, without user secrets and with read-only permissions.
   Hook availability never removes a CI check.

Use pinned Node/npm and tools; bootstrap commands are in the linked guide.
`verify` uses fixture data and makes no source/API/model calls. `--online` adds
registry advisory checks. Dependency/tool installation needs public network access.
Diagnostics identify the file/line where supported and give a rerun command.
Correct the cause, re-run the failed stage, then re-run the complete required gate.
Automatic fixes must be limited to reviewed mechanical formatting; never run
unsafe or semantic fixers unattended. Hooks only check; they do not rewrite files.

## Completion

- Verify the actual CLI/consumer entry, including fixture failures and replay.
- Cover idempotence, anchors, missing/empty versus failed fetch, real overlapping
  runs and interrupted-run recovery. Never contact external APIs in unit tests.
- Run the common gates; do not claim success for checks that were not run or failed.
- Record tool versions, dependency exceptions, negative-gate evidence and remaining
  limits. A failed security gate is a review blocker: keep the PR draft, report it
  and preserve the failing gate until the underlying issue is resolved.
- Confirm only intended files changed, checkpoints/secrets/generated data are not
  committed, and provide a branch/PR plus test results. Do not merge or deploy.
