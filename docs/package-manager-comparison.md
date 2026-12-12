# One-time alternative package-manager comparison

## Decision

Do **not** migrate PR #23 to pnpm in this change. A single official candidate,
**pnpm 12.29.0 on Linux x64 / Node 26.15.0**, installed and ran the same application
checks successfully. That is functional compatibility, not a clean whole-toolchain
security result. Native dependency findings and a substantial parallel lock system
remain; no existing audit was removed to obtain a green result.

No main-checkout package manifest, old lockfile, workflow, schedule or Git hook was
changed for the experiment. Only this report and its audit-guide link are proposed.
The PR remains draft and its existing npm audit blocker remains active.

## Isolation and official distribution

Comparison started from PR head `309e40e8e3e07ba7994d118fcb195fc6297a4bd2` in a
throwaway detached Git worktree under `.tools/pnpm-comparison`. Package-manager
home and package store were also kept under `.tools`; no global installation,
shell startup file, global hook/config or production operation was used.

The public registry resolved the current stable candidate as 12.29.0. Both the
`pnpm` wrapper and matching `@pnpm/exe.linux-x64` archive were downloaded from their
exact version metadata and checked against official `dist.integrity` SHA512s:

```text
pnpm@12.29.0
sha512-3q6a4pKKUXx0tiL0aCmoYSZcAk2KJvCQDVUaiU8CaVG4w6i/oJzM2hUtNUra4p/eozZn9nrWsZwHlFClI5oocQ==
@pnpm/exe.linux-x64@12.29.0
sha512-mDruKCmsGUqjfdPn8UuE8f/AyzOnM4jOOcV+biMlUwTZ2JnmZJ2z0Jn0aszNxaMiBR7np8qKvUq+hp+zHYbTQQ==
```

The unmodified binary reported `12.29.0`. Its matching official wrapper `dist/`
was provided as required by that distribution. Installer lifecycle scripts were
not used to configure the machine. The [official installation guide](https://pnpm.io/installation)
describes this native release line; a "zero dependencies" registry headline is
not evidence that its executable or bundled tools have no dependencies.

## Audit the tool, not only the project

The wrapper contains **17 identifiable bundled JS package versions**, including
node-gyp 12.3.0, tar 8.1.5 and undici 7.30.5. Their actual package.json name/version
inventory was sent to the public npm bulk advisory endpoint, with no severity
filter or ignored advisories. It returned `{}`. Root and web project `pnpm audit
--audit-level=low --json` also returned zero findings, including development and
optional dependencies. Those three results do not cover the native program by
themselves.

The official tag `v12.29.0` Cargo.lock was fetched and SHA256 recorded:

```text
4218cc21df2eeb9ceee77dcfe88d5bd5f8d1d6c260c1c05bbde29d65bf788344
```

All **814 registry crate/version entries** were queried through OSV's public batch
API. The following seven packages had records. The RSA GHSA/RUSTSEC IDs alias the
same issue, so eight returned IDs are not eight distinct vulnerabilities.

| Crate version | Advisory / information | Classification |
| --- | --- | --- |
| bincode 1.3.3 | RUSTSEC-2025-0141 | Unmaintained information |
| chrono 0.4.45 | RUSTSEC-2026-0543 | Unmaintained information |
| humantime 2.4.0 | RUSTSEC-2026-0542 | Unmaintained information |
| crypto-bigint 0.5.5 | RUSTSEC-2026-0387 | Cryptographic timing issue |
| curve25519-dalek 4.1.3 | RUSTSEC-2026-0620 | AVX-512 arithmetic issue |
| h2 0.3.27 | RUSTSEC-2026-0258 | HTTP denial-of-service issue |
| rsa 0.9.10 | RUSTSEC-2023-0071 / GHSA-c38w-74pg-36hr | One aliased cryptographic timing issue |

Conservative Cargo.lock graph traversal found paths from `pnpm-cli` to each:
`pnpr → libsql` for bincode/chrono/h2, `pnpr → object_store` for humantime, and
`pnpm-engine-pm-yarn-resolver → pnpm-crypto-shasums-file → pgp` for the crypto
packages (with `cx448` between pgp and crypto-bigint).

These are source-lock dependency paths, **not proof that every crate or affected
feature is compiled into or reachable in this Linux binary**. Cargo.lock includes
multiple targets/features, and the release assets did not provide a binary SBOM
that closes that distinction. Embedded JS vendor code without separate version
metadata also cannot be fully attributed by a package.json inventory. No exploit,
private-key operation or attack reproduction was attempted. Nothing was excluded
on speculative non-reachability; a clean complete native-toolchain audit was not
established, so the candidate was not adopted.

## Functional comparison

Only the throwaway worktree's root/web manifests were changed to pin pnpm 12.29.0.
Existing safe overrides were moved into **candidate-only** workspace configuration;
strict peer validation stayed enabled. `pnpm import` read the existing npm locks,
then both root and web installed with `--frozen-lockfile --ignore-scripts` using
an isolated store.

| Same behavior/check | Observed result with pnpm-installed dependencies |
| --- | --- |
| Root strict TypeScript | Passed |
| Root fixture suite, including real writer overlap and interrupted recovery | 304 passed |
| Biome source/config lint and format | Passed, no rewrites |
| Markdown lint | Passed |
| actionlint with the existing built-in scope | Passed |
| gitleaks | Passed from the candidate root, so the parent `.tools` exclusion did not hide the source scan |
| Astro/CSS format, Astro diagnostics, Worker strict types | Passed |
| Worker fixture suite | 41 passed |
| Fixture static site build | 19 pages built |
| Root and web application dependency audits | Zero findings each |

These were the same application checks, not a claim that the repo's unchanged npm
version/policy and toolchain audit gates suddenly passed under pnpm. No alternative
CI workflow or hook implementation was enabled. Tests used their existing network
mocks and fixture data; no Notion, model, notification, deploy or backlog command ran.

## Why this is not a small isolated switch

Keeping the old locks untouched produced two additional pnpm lockfiles:

| Candidate-only file | Bytes | Lines |
| --- | --- | --- |
| Root pnpm-lock.yaml | 88,306 | 2,734 |
| Web pnpm-lock.yaml | 158,975 | 4,847 |

That is **7,581 additional lockfile lines**, plus two workspace configuration files
and two manifest changes, before a separately pinned/audited pnpm toolchain and
its native dependency inventory are integrated. It would duplicate the root/web
lock authority while production continues using npm. The current common verifier,
bootstrap, hooks and CI also explicitly validate npm. Keeping that existing npm
check leaves its 13 findings red; simply deleting it after switching one CI path
would hide the still-used operational toolchain and is not an acceptable fix.

All three original package-lock.json files and every existing workflow were
compared byte-for-byte between the main and candidate checkouts and matched.
Generated pnpm locks/configuration and the disposable worktree are not part of the
proposed branch. This experiment did not alter operational approval requirements.

## Result and remaining boundary

The comparison ends here: one candidate, no forced migration or further package-
manager matrix. The npm blocker documented in [npm audit scope](npm-audit.md)
remains. A later migration would need an explicit lock-authority/operational
boundary decision and a toolchain audit that covers native and bundled components,
with resolved findings or a separately reviewed applicability determination.
No check threshold, secret scanner, failing result or production workflow was
removed or weakened, and no messages to third parties were sent.
