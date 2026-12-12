# npm audit scope and unresolved distribution blocker

## Separate audit scopes

Rechecked on 2026-12-12 with the pinned Node 26.15.0/npm 12.2.3, the same
`--audit-level=low`, no omission of development dependencies and no allowlist:

| Lockfile / command working directory | Exit | Affected packages |
| --- | --- | --- |
| Root `package-lock.json` / repository root | 0 | 0 |
| `web/package-lock.json` / `web` | 0 | 0 |
| `tools/package-lock.json` / `tools` | 1 | 13: high 2, moderate 11 |

The 13 are not 13 collector runtime dependencies or 13 separate exploit examples.
They are npm audit's affected-package records: npm is the direct dependency of the
**toolchain** manifest, and the remaining twelve are inside its distributed CLI
bundle. Three packages have direct advisory records (tar, glob, minimatch); other
records propagate exposure through that dependency graph. No exploit was run.

Paths in the table are relative to `tools/`, not the repository root:

| Package | Installed version | Severity | Classification | Exact path |
| --- | --- | --- | --- | --- |
| `@npmcli/arborist` | 10.0.5 | moderate | inherited dependency finding | `node_modules/npm/node_modules/@npmcli/arborist` |
| `@npmcli/map-workspaces` | 6.0.0 | moderate | inherited dependency finding | `node_modules/npm/node_modules/@npmcli/map-workspaces` |
| `@tufjs/models` | 5.0.0 | moderate | inherited dependency finding | `node_modules/npm/node_modules/@tufjs/models` |
| `glob` | 13.0.6 | moderate | direct advisory | `node_modules/npm/node_modules/glob` |
| `ignore-walk` | 9.0.0 | moderate | inherited dependency finding | `node_modules/npm/node_modules/npm-packlist/node_modules/ignore-walk` |
| `libnpmdiff` | 9.0.5 | moderate | inherited dependency finding | `node_modules/npm/node_modules/libnpmdiff` |
| `libnpmexec` | 11.0.6 | moderate | inherited dependency finding | `node_modules/npm/node_modules/libnpmexec` |
| `libnpmfund` | 8.0.5 | moderate | inherited dependency finding | `node_modules/npm/node_modules/libnpmfund` |
| `libnpmpack` | 10.0.5 | moderate | inherited dependency finding | `node_modules/npm/node_modules/libnpmpack` |
| `minimatch` | 10.2.5 | moderate | direct advisory | `node_modules/npm/node_modules/minimatch` |
| `npm` | 12.2.3 | high | inherited dependency finding | `node_modules/npm` |
| `tar` | 7.5.22 | high | direct advisory | `node_modules/npm/node_modules/tar` |
| `tuf-js` | 6.0.0 | moderate | inherited dependency finding | `node_modules/npm/node_modules/tuf-js` |

Thus the highest finding at `tools/node_modules/npm` is a meta/dependency finding;
`tools/node_modules/npm/node_modules/tar` is the underlying high-severity package.
For example, the reviewed [tar advisory](https://github.com/advisories/GHSA-7c32-79xj-j3jp)
affects versions below 8.0.2. The bundled 7.5.22 is inside that range. The exact
advisory JSON is produced by the commands below; advisory counts may change later.

## Official compatible distributions checked

The public registry currently reports `latest` and `next-12` as **12.2.3**,
`next-11` as **11.21.3** and `next-10` as **10.9.11**. Each official npm tarball was
read in memory and its SHA512 checked against registry `dist.integrity`; none was
executed for this inspection. All three allow Node 26 according to their engine
metadata:

| Official npm distribution | Bundled tar | Bundled glob | Bundled minimatch | Result |
| --- | --- | --- | --- | --- |
| 12.2.3 | 7.5.22 | 13.0.6 | 10.2.5 | Contains affected packages |
| 11.21.3 | 7.5.22 | 13.0.6 | 10.2.5 | Same affected tar; downgrade does not fix it |
| 10.9.11 | 7.5.22 | 10.5.0 | 9.0.9 | Same affected tar; downgrade does not fix it |

The npm bundled in the checked official Node 26.15.0 runtime is 11.21.3 and has
the same affected tar/glob/minimatch as that registry distribution. Simply using
the runtime's default npm would not fix this. The official
[release list](https://github.com/npm/cli/releases) and
[latest changelog](https://github.com/npm/cli/blob/latest/CHANGELOG.md) were also
checked. An upstream [glob/minimatch update PR](https://github.com/npm/cli/pull/10405)
is source work, not evidence of a fixed published CLI distribution.

Fixed individual library releases exist, but ordinary manifest overrides did not
replace npm's already-bundled modules; `npm ls` and the actual installed package
versions confirmed that. A custom rebuilt/patched CLI would need a separate
compatibility and distribution review. No fabricated npm bundle, prerelease,
threshold change, ignored failure or unverified downgrade was used to make CI green.
The compatible pinned runtime/CLI remain 26.15.0/12.2.3 **with this unresolved gate**;
they are not described as a security-fixed toolchain.

## Reproduce classification (no exploit or private credentials)

After the locked bootstrap in the README:

```bash
npm audit --audit-level=low --json
npm audit --prefix web --audit-level=low --json
npm audit --prefix tools --audit-level=low --json
npm ls --prefix tools npm tar glob minimatch --all
npm view npm dist-tags --json
npm run verify -- --online
```

The first two audits currently return 0; the tools audit returns 1. The combined
entry runs all offline checks, audits root and web, then fails at tools. Keep that
nonzero exit code. Installation and advisory queries need public network; tests
and Git hooks remain fixture-based and need no model/API authentication.

## Remaining steps and CI impact

1. Obtain an actual official compatible stable npm distribution whose distributed
   dependency bundle resolves **all** findings at the unchanged low threshold.
   Recheck registry metadata, tarball integrity and installed component versions.
2. Update the exact toolchain dependency and lockfile, root/web package-manager
   metadata and common version check together; synchronize README/guide versions.
   If Node requirements change, review and pin the compatible runtime too.
3. Start from locked installs. Run early/full checks and the unchanged online
   audits. Repeat the synthetic broken changelog fixture at the early command and
   actual staged Git hook, restore it, stage the repair and verify success.
4. Push to the same review branch and inspect the real `CI / verify` job logs;
   success must include tools audit, not only tests or application audits.

Only PR #23's review branch contains these proposed CI changes. The known
[CI run](https://github.com/toru-oizumi/ai-news-collector/actions/runs/48951981067)
passed installs, 304+41 tests/static/build checks and the root/web audits, then
failed on the tools audit. Future runs on this branch should remain red while
these findings remain. The PR stays draft; no merge, default-branch settings,
production workflow invocation, schedule, billing, notification or backlog
operation was performed. No production operation should be run to validate this fix.

Codex automatic `PostToolUse` dispatch remains **unverified**: this cloud delegation
does not establish local command-hook support plus user-granted hook trust.
The installed Git pre-commit hook and explicit early-command fallback are tested
separately. Hook trust/permission checks have not been bypassed.

## Follow-up validation evidence

The same broken changelog fixture was rechecked during this follow-up. The early
command exited 1; an actual commit of the broken index exited 1; repairing only
the working file still exited 1; restoring and staging the original made the early
command pass. HEAD stayed unchanged during all negative trials. Git's configured
local pre-commit entry was used; this is not evidence of automatic Codex dispatch.

The English/Japanese README command blocks were compared for equality, all relative
links in both README files and the audit/legacy references were checked for existing
targets, and every named npm script was checked against the manifest. The old
README body was preserved in `legacy-operation.md` with only heading/link-location
adjustments. The documented version and live collection/replay commands were
exercised against an isolated `.runtime/diff-trial/state.json`, without credentials.

## Bounded alternative comparison

A one-time official pnpm 12.29.0 comparison in a disposable worktree passed the
same 345 application tests and builds, but did not establish a clean native
toolchain audit and would add 7,581 parallel lockfile lines. It was not adopted.
See [the comparison and audit limits](package-manager-comparison.md). Existing
locks, operational workflows and required audit gates remain unchanged.
