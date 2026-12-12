# Primary-source diff crawler

This is a manual, opt-in collector for three explicit official sources:

| Source | Read URL | Original item URL |
| --- | --- | --- |
| OpenAI Python SDK releases | <https://github.com/openai/openai-python/releases.atom> | Release tag URL |
| Ollama releases | <https://github.com/ollama/ollama/releases.atom> | Release tag URL |
| Claude Code changelog | <https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md> | GitHub changelog with version anchor |

It imports the existing `rss-parser` dependency and `runtime/reports.atomicJson`.
It has no connection to collection queues, scoring, enrichment, brief, Notion,
Slack, newsroom, Vault or publishing. No credentials are required, no model is
called, and no workflow or schedule is changed.

## Run and retrieve

```bash
npm ci
npm run collect:diff
npm run collect:diff -- --replay
# An isolated trial, kept separate from the normal checkpoint:
npm run collect:diff -- --state .runtime/diff-trial/state.json
npm run collect:diff -- --state .runtime/diff-trial/state.json --replay
```

`--state` defaults to `.runtime/diff/state.json` (gitignored). Keep this file on
persistent storage and use the same path on subsequent runs. One writer only.
There are at most three sequential GETs per collection, with a 20-second timeout
and 2 MB response limit each. Redirects, non-2xx, unsupported parsing and empty
sources fail explicitly; no retry loop runs. Replay reads only local state,
requires an existing valid file, and makes no network requests.

The JSON written to stdout describes the current run:

- `observedAt`: collection observation timestamp, separate from publication.
- `sources`: `baseline`, `ok` or `failed`, observed and duplicate counts, change
  counts and explicit errors. Any failure produces exit code 1; successful sources
  still commit. Zero changes with a failed source is not evidence of no news.
- `changes`: only `added` and `updated` items since that source's baseline.
  Each carries source ID, observation timestamp and full `before`/`after` snapshots;
  additions have `before: null`. Snapshots include original URL, title, content,
  `publishedAt`, `firstObservedAt`, `observedAt` and a content fingerprint.

The **first successful fetch of each source is a baseline**, with zero changes.
A failed first fetch does not initialize that source: its first successful retry
also baselines silently. This avoids flooding old releases into a daily brief.
The full baseline is retained in state for comparison, never emitted as news.
GitHub Atom feeds often supply only `updated`; publication remains `null` unless
an explicit Atom `published` is present. Claude version headings have no explicit
dates, so their publication dates remain `null` too.

Exact repeats increment `duplicates`; changed title/date/content produces an
`updated` event. Known tracking parameters are removed; semantic query parameters
and meaningful anchors remain. Versions sharing a changelog page stay distinct.
Entries that fall out of a rolling feed are retained in the ledger: reappearance
alone is not news. No deletion events are inferred from absence. Conflicting
same-URL entries fail the source instead of picking an arbitrary winner.

One atomic JSON rename commits both the ledger and all run events, so stdout loss
can be recovered with `--replay`. State stores historical before/after content and
failure diagnostics; replay returns all runs, including baselines and failures.
Consumers must track which saved events they have consumed; replay does not imply
new delivery. Nothing in this command posts or sends the events automatically.

## Switching procedure (not performed by this change)

1. Review the branch and tests. Run once against an isolated state path and inspect
   baseline counts, original URLs/anchors and null publication dates.
2. Repeat using the same state path. Expect duplicate counts and zero changes unless
   an original source changed; check exit status and every source's diagnostic.
3. Preserve this state file across environments before adopting the command.
   Restoring the same checkpoint preserves dedup; using a new empty path baselines
   again and may intentionally miss changes during that reset window.
4. Separately review any future consumer or scheduler change. Use only `changes`
   from successful post-baseline runs, with the original URL and publication status.
   This change does not feed the existing morning edition or stop its schedule.
5. Leave the old backlog untouched. Migration, deletion, operational pause/resume
   and delivery integration require separate decisions. To stop this manual trial,
   simply stop invoking the new command; existing entry points are unchanged.

An existing `<state>.lock` causes a hard failure. After a killed process, verify
that no writer is still running, preserve the checkpoint, and only then remove
that stale lock directory. Corrupt state fails closed; restore a known-good copy
rather than deleting it to make an error disappear. A changed source URL under an
existing ID also fails; review it and choose a new ID/baseline explicitly.

## Verification and limits

```bash
npm run test:run -- src/diff
npm run typecheck
npm run collect:diff -- --state .runtime/diff-review/state.json
npm run collect:diff -- --state .runtime/diff-review/state.json --replay
```

Fixture tests prohibit network access and cover baseline suppression, repeated
URLs, updates/additions with persisted before/after snapshots, replay through the
CLI, null dates, version anchors, rolling windows, partial failures, recovery,
empty/malformed responses, conflicting entries, corrupt state and writer locks.

A manual read-only trial retrieved 10 SDK releases, 10 Ollama releases and 458
Claude Code version sections. All three baselined with zero emitted changes.
A second read exposed rotating signed image URLs; a regression fixture now verifies
that signature rotation alone is suppressed. A fresh baseline followed by a second
real CLI read then reported duplicates of 10/10/458 and zero changes for all sources. No production state, credentials or
external delivery was used.

Limits: the release Atom feeds expose a bounded rolling window; changes that appear
and disappear between runs can be missed. Parsing depends on official source
formats and fails when no supported sections/items remain; subtle partial format
changes can still omit content. Rotating `jwt` signatures on GitHub embedded image URLs are removed before
comparison; other content edits (including cosmetic edits) count as changes. This is source-level dedup, not semantic cross-source or morning-edition
comparison. It avoids a new full-feed dump but cannot promise no overlap with an
independently produced morning edition. State/history grow without automatic
compaction, and this file-based collector is intended for small manual runs.
Machine/power-loss durability and production schedule behavior were not tested.
