# AI News Collector

[English](README.md) | [日本語](README.ja.md)

Collect changes from a small, explicit set of official AI release sources without
an LLM. The new **manual diff crawler** lives alongside the existing news
collection, Notion, enrichment and gated-site workflows. Their schedules have
**not been switched** to this crawler. See the preserved
[legacy operations reference](docs/legacy-operation.md) for those existing paths.

## Purpose and boundaries

The diff crawler reads OpenAI Python SDK releases, Ollama releases and the Claude
Code official changelog. It suppresses the first full feed, persists original URLs
with meaningful anchors, records publication dates separately from observation
times, and emits additions/edits on later runs. It does not summarize, rank,
publish, notify, migrate old backlogs or change model/API billing settings.

It deduplicates its own observed source entries. It does **not** compare meaning
against an independently generated morning edition or guarantee zero overlap
between different sources. Nothing is sent to that edition automatically.

## Prerequisites and first setup

Use Node **26.15.0 LTS** and npm **12.2.3**. The runtime is recorded in
[.node-version](.node-version) and [.mise.toml](.mise.toml). Linux x64 is currently
required for the checksum-pinned actionlint/gitleaks setup; other platforms have
not been verified. Public network access is needed for installation and live
source reads. No API keys, model account or paid service is needed for this trial.

From the repository root, after selecting Node 26.15.0:

```bash
npm ci --prefix tools --ignore-scripts --no-audit
export PATH="$PWD/tools/node_modules/.bin:$PATH"
node --version # v26.15.0
npm --version  # 12.2.3
npm ci --ignore-scripts --no-audit
npm ci --prefix web --ignore-scripts --no-audit
npm run setup:tools
npm run hooks:install
```

All installs use committed lockfiles. `--no-audit` separates installation from the
explicit required audit gate; it does not disable the audit in verification.
Dependency lifecycle scripts are disabled. `setup:tools` verifies official release
SHA256s before extracting tools into the gitignored `.tools/bin` directory.
Do not copy `.env` or provide credentials for fixture verification.

## Minimal example without paid APIs

```bash
npm run collect:diff -- --state .runtime/diff-trial/state.json
# Run again later with the SAME path to collect changes:
npm run collect:diff -- --state .runtime/diff-trial/state.json
# Read saved runs again, offline:
npm run collect:diff -- --state .runtime/diff-trial/state.json --replay
```

Collection makes at most three public GETs; replay makes none. Each source's first
successful fetch creates a **baseline with zero emitted changes**, including a
source that first failed and later recovered. A fresh state path creates a fresh
baseline, not a backlog import. Unknown publication dates remain `null`; an Atom
`updated` timestamp is not substituted for a publication date.

## Saved data and failures

The default file is `.runtime/diff/state.json`; `--state` selects another path.
Keep and back up the same checkpoint for subsequent runs. It contains source
ledgers plus run history with original URLs, titles/content, publication dates,
first/latest observations, fingerprints and added/updated `before`/`after`
snapshots. Ledger and history commit in one atomic JSON rename.

Stdout reports `baseline`, `ok` or `failed` per source, duplicate/change counts and
diagnostics. Any failed source gives exit code 1 even if other sources succeeded.
Empty/malformed feeds and HTTP failures are not reported as successful duplicates.
Entries that disappear from rolling feeds stay in the ledger; their reappearance
alone is not new. Meaningful anchors remain distinct. Rotating GitHub image URL
signatures do not count as edits. No deletion event is inferred from absence.

Replay returns saved history, including old changes and failures; it is not a new
delivery queue. See [the data contract and switching procedure](docs/diff-crawler.md).

## Hooks and fixing a failure

[AGENTS.md](AGENTS.md) defines the development scope and completion contract.
The three stages share [one verification implementation](scripts/verify.mjs):

1. After edits: `npm run verify:early`. The repo-local Codex `PostToolUse` definition
   invokes this when supported and trusted. Review it normally in `/hooks`; do not
   bypass trust. Local command-hook dispatch was **not verified** in this delegated
   cloud environment, so the explicit command is the tested fallback.
2. Before commit: the Git hook installed above verifies an isolated snapshot of the
   **exact index** and blocks failure. An unstaged fix cannot hide broken staged
   content. The actual Git hook was tested; it is distinct from Codex dispatch.
3. On every push/PR: CI runs the full checks plus online dependency audits, with
   read-only permissions and no user secrets. A missing local hook removes no CI gate.

Hooks never auto-fix source. Read the reported file/line and reason, fix it, rerun
the printed command, stage the fix, then retry the commit. For formatting-only
changes use the repository's formatter and review the diff. Never use unsafe
fixers, `--no-verify`, failure suppression or a lower audit threshold to pass.
The hook installer changes only this checkout's local `core.hooksPath` and refuses
to replace a different local hook path. To uninstall it:

```bash
git config --local --unset core.hooksPath
```

## Local and CI verification

```bash
npm run verify:early
npm run verify
npm run verify -- --online
```

The offline command runs strict root/site/Worker types, source lint/format,
Astro/CSS formatting, docs lint, fixture tests/build, actionlint and redacted secret
scans. Tests reject unmocked fetch/HTTP(S) calls by default. The site build forces
the committed fixture and restores any original local snapshot afterward. The
online option additionally audits root, web and the pinned npm CLI toolchain at
**low severity and above**. Installation/audits require public network access;
fixtures need no authentication, model calls or billing.

Verified locally after fresh locked installs: **304 collector tests + 41 Worker
tests**, static checks and a 19-page fixture site build. A deliberately broken
changelog fixture failed the early command and real Git commit; fixing only the
working tree still failed the broken index, then staging the repair passed.
Live public reads baselined 10/10/458 entries and a repeat reported the same
numbers as duplicates with zero changes.

**The full gate is currently red.** Root/web audits reported zero findings; the
npm CLI 12.2.3 bundle reported **13 affected packages (2 high, 11 moderate)**.
[PR #23](https://github.com/toru-oizumi/ai-news-collector/pull/23) remains a draft;
[the actual CI run](https://github.com/toru-oizumi/ai-news-collector/actions/runs/48951981067)
failed at that audit after the other checks passed. Offline success is not full
completion. See [the exact audit scope and remaining work](docs/npm-audit.md) and
[tool choices, exceptions and negative evidence](docs/development-gates.md).

## Troubleshooting and adoption

| Symptom | Action |
| --- | --- |
| Wrong Node/npm or missing tool | Select the pinned versions and repeat the locked bootstrap/setup above. Do not install floating tools. |
| HTTP/parse/empty-source error | Read each source diagnostic; preserve state, then retry later. A failed source's first success still baselines. |
| Existing `<state>.lock` | Confirm no writer is running, preserve state, then remove only that stale lock directory and retry. |
| Corrupt state or changed source URL | Restore a verified checkpoint or review a new source ID/baseline; do not delete state to silence the error. |
| Git commit fails after a working fix | Stage the fix and retry; the hook checks the index. |
| Codex hook absent/untrusted | Use `verify:early` explicitly. Review trust in a supported client; do not bypass permissions. |
| Dependency audit fails | Identify the project versus npm bundle target, use an actual compatible fixed distribution, and rerun the same gate. Current blocker details are linked above. |

Adoption is manual: inspect an isolated baseline, repeat against the same state,
preserve it across runs, then separately review any consumer/scheduler switch.
No existing schedule, notification, backlog, Notion or billing operation was
changed or executed for adoption. Production integrations, artifact recovery in
existing workflows, non-Linux platforms and automatic Codex hook dispatch remain
unverified. Existing operational explanations are preserved in the
[legacy reference](docs/legacy-operation.md); do not confuse their production
commands with this credential-free trial.

## License

MIT
