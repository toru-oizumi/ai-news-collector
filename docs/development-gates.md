# Development gates and toolchain

## Bootstrap (Linux x64)

Use Node **26.15.0**, the latest LTS checked against the official
[Node release](https://nodejs.org/en/download/archive/v26.15.0).
`.node-version`, `.mise.toml`, package engines and Actions agree on this runtime.
The isolated review download was checked against official SHASUMS256.

```bash
# Select Node 26.15.0 first, e.g. via mise. No global hook/config changes are needed.
npm ci --prefix tools --ignore-scripts --no-audit
export PATH="$PWD/tools/node_modules/.bin:$PATH"
npm --version # 12.2.3
npm ci --ignore-scripts --no-audit
npm ci --prefix web --ignore-scripts --no-audit
npm run setup:tools
npm run hooks:install
npm run verify:early
npm run verify
npm run verify -- --online
```

All three npm installs use lockfile v3; direct versions and overrides are exact.
The npm bootstrap itself has a committed lockfile and integrity metadata. Install
scripts are disabled; tests/builds do not install browsers or execute production
commands. `setup:tools` downloads official Linux x64 archives, validates committed
SHA256s and extracts only the named binaries into gitignored `.tools/bin`.
Other operating systems/architectures currently require a Linux x64 environment.

## Gate responsibilities

| Gate | Purpose and fixed implementation |
| --- | --- |
| Policy | Exact direct versions, manifest/lock agreement, SHA512 registry integrity, approved Actions SHAs, PR CI permissions and no failure/path bypasses |
| TypeScript | Root 7.0.2 strict checks with explicit Node/test globals, override/switch checks; site 6.0.3 and Astro strict config; Worker strict plus unchecked index checks |
| Biome 2.6.10 | TypeScript, development JS and selected JSON lint/format/import checks; warnings fail |
| Prettier 3.10.2 + Astro plugin 1.1.2 | Only Astro templates and CSS; no overlap with Biome's source scope |
| markdownlint-cli2 0.24.2 | Documentation structure/tables |
| Vitest 5.1.2 | Collector and Worker fixtures; global fetch and Node HTTP(S) requests fail by default unless explicitly mocked |
| Astro 7.5.1 | Site diagnostics and static build against a forced committed fixture; original local snapshot is restored afterward |
| actionlint 1.7.12 | Workflow YAML, expression contexts, job/action input consistency; this gate uses its built-in analysis, not optional unpinned ShellCheck/Pyflakes integrations |
| gitleaks 8.30.1 | Redacted source-tree scanning; full Git history in full working/CI verification; generated dependency/runtime/binary directories excluded |
| npm audit | Online advisory checks at **low** and above for root, web and the npm toolchain; any advisory/service failure fails CI |

No overlapping ESLint, second TypeScript checker or arbitrary coverage percentage
was added. Astro's checker handles template types; the Worker remains a separate
runtime/type boundary. V8 coverage tooling was updated with Vitest but is not a
substitute for behavior fixtures.

`verify:early` checks edited files for supported formatting, root types and unit
tests, docs, secrets, and relevant workflow/site gates. The full command always
runs all gates. It never fixes source files. Failure output retains native
file/line diagnostics and prints a command to rerun.

## Hooks and trust

No existing repository harness or hooks were present. The installed CLI was
`codex-cli 0.172.0-alpha.2`; its help exposes hook trust and the official
[Codex hooks documentation](https://learn.chatgpt.com/docs/hooks) describes
repo-local `.codex/hooks.json` and `PostToolUse` feedback.

The repo definition covers patch/edit/write and Bash tool completion. The handler
runs `verify --changed`, returns blocking diagnostic feedback and does not approve
permissions or modify files. It resolves the repo independently of a subdirectory.
The normal user `/hooks` review/trust step remains required. This delegated cloud
execution does not guarantee local command-hook dispatch; the same command is the
explicit fallback. No bypass flag, global config or trust state was changed.

`hooks:install` changes only `git config --local core.hooksPath .githooks`; it refuses
to replace a different existing local hook path. Undo with
`git config --local --unset core.hooksPath`. It is an explicit setup command, not
an npm lifecycle side effect. The pre-commit hook copies the index to an isolated
temporary checkout, shares only installed dependencies/tools and runs the full
common offline checks. Unstaged fixes cannot hide broken staged content. It does
not access external services, change the index or rewrite source files. Git hooks
are a feedback mechanism, not a security boundary; CI independently runs full
checks and online advisories even when a hook is absent.

## Dependency changes and exceptions

The feature implementation was committed before the toolchain update. The update
uses registry stable versions checked on 2026-12-12:

- Node 24 to 26.15.0 LTS; npm 11.21.3 to 12.2.3, isolated rather than globally installed.
- TypeScript 5 to 7.0.2 at root. Explicit type globals accommodate the newer defaults.
  The [TypeScript 7 release](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)
  describes the native compiler. Site TypeScript stays at 6.0.3 because the latest
  `@astrojs/check` 0.9.12 declares a `^5 || ^6` peer range; no peer-force flags were used.
- Biome 1 to 2.6.10 with official configuration migration. Import ordering and
  formatting were made mechanical; new optional-chain/unused-import diagnostics
  were reviewed and fixed. No lint rule was disabled to pass.
- Vitest/coverage 2 to 5.1.2 at root and 4 to 5.1.2 on the site. The
  [migration guide](https://vitest.dev/guide/migration/) was reviewed; explicit test
  discovery remains, and the entire old suite passed before adding new cases.
- Cheerio 1.2.0, Playwright 1.66.0, tsx 4.23.15, markdownlint-cli2 0.24.2,
  Astro 7.5.1, Workers types 5.20261210.1 and Wrangler 4.173.1 are exact stable pins.
  rss-parser 3.13.0 was already current. Existing Playwright production behavior
  was not exercised; unit tests inject their body fetchers.
- Notion SDK uses 2.3.0, the compatible 2.x line, rather than latest 5.35.0.
  Its [official API migration](https://developers.notion.com/guides/get-started/upgrade-guide-2025-09-03)
  requires data-source IDs and endpoint changes, outside the authorized Notion scope.
- `css-what` 8.1.0 (root and site) and KaTeX 0.19.1 (documentation toolchain) are
  explicit transitive overrides for current advisory fixes. Parser/scraper fixtures,
  documentation lint and site builds validate compatibility; no live Notion calls
  were made.

All external Actions are listed in `scripts/actions-lock.json`. Their official
release refs were resolved to the recorded commits and `action.yml`/release notes
were read. They run on Node 24 and require hosted runners supporting it. Inputs used
here remain supported; github-script uses the injected `github` and built-in `fs`,
so its v9 ESM/getOctokit changes do not affect these scripts. Artifact/cache handoff
in the existing operations was not invoked. The only operational workflow edits
are immutable Action pins, runtime/package-manager installs and scoped permissions;
triggers, schedules, existing failure handling and approval conditions are preserved.

## Security blocker

The online gate deliberately remains failing for **npm 12.2.3's bundled
transitive dependencies**. The initial toolchain audit reported 13 affected
packages (2 high, 11 moderate), including tar 7.5.22, glob 13.0.6 and minimatch
10.2.5. Published fixes exist, but npm ships these inside its bundle; ordinary
root overrides did not replace them (`npm ls` verified this). Ineffective overrides
were removed. No patched npm bundle was invented, no downgrade chosen just for a
clean audit, and the audit threshold/gate was not weakened.

Root/site overrides address their own advisory findings; the npm toolchain finding
must be resolved before treating CI as green or merging. Re-run the online command
against current registry advisories. Local offline verification passing does not
mean the complete security gate passed. The PR stays draft.

## Negative gate evidence

A synthetic fixture change replaced `## 2.1.1` with `## unsupported` in
`src/diff/__tests__/fixtures/changelog.md`. The actual entry points produced:

| Trial | Observed outcome |
| --- | --- |
| `npm run verify:early` on broken working fixture | Exit 1, two fixture assertions failed with test file/line and rerun command |
| `git add` broken fixture, then real `git commit` | Exit 1 from installed pre-commit; HEAD unchanged |
| Restore working fixture without staging the fix, then real `git commit` | Still exit 1; exact staged snapshot remained broken; HEAD unchanged |
| Restore and stage the original fixture | Complete offline verification passes again |

The fixture was restored byte-for-byte and no negative-test commit was created.
To reproduce, preserve any work first, make the same one-line fixture edit, invoke
`verify:early`, stage it and try a commit. Repair it, stage the repair and rerun the
normal entry. Do not bypass the hook. Temporary full logs are under gitignored
`.tools/negative-*.log` in the review checkout. The documented results refer to the
explicit early-command fallback and actual Git hook, not autonomous Codex dispatch.

## Evidence and limits

Fresh `npm ci --ignore-scripts` installs were exercised for tools, root and web.
`npm run verify` passed with 304 collector tests, 41 Worker tests, strict type
checks, lint/format, actionlint, redacted source/history scans and a 19-page fixture
site build. `npm run verify -- --online` reached both clean application audits,
then exited 1 on the npm bundle audit. It was not reported as a passing CI gate.

The review checks include baseline suppression, anchored version identity, null
publication, rolling-window reappearance, content edits versus rotating GitHub
image signatures, real overlapping writer rejection, and a killed subprocess
followed by explicit stale-lock recovery and idempotent continuation.

Production workflows, Notion, model calls, browser installation, billing and all
external delivery were not executed. No branch-protection setting was changed;
repository administrators should require the `CI / verify` result before merge.
Codex trust UI/autonomous hook dispatch and non-Linux platforms remain unverified.
The fixture build checks correctness, not production latency or semantic overlap
with a separate morning edition.
