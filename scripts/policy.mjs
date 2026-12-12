import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

for (const directory of [".", "web", "tools"]) {
  const manifest = JSON.parse(readFileSync(`${directory}/package.json`, "utf8"));
  const lock = JSON.parse(readFileSync(`${directory}/package-lock.json`, "utf8"));
  assert.equal(
    lock.lockfileVersion,
    3,
    `${directory}/package-lock.json:1: expected npm lockfile v3`
  );
  for (const group of ["dependencies", "devDependencies"]) {
    assert.deepEqual(
      lock.packages[""][group],
      manifest[group],
      `${directory}/package-lock.json:1: ${group} must match package.json; rerun locked npm install`
    );
    for (const [name, version] of Object.entries(manifest[group] ?? {})) {
      assert.match(
        version,
        /^\d+\.\d+\.\d+$/,
        `${directory}/package.json:1: ${name} must use an exact stable version`
      );
    }
  }
  for (const [name, entry] of Object.entries(lock.packages)) {
    if (!name || entry.link || entry.inBundle) continue;
    assert.match(
      entry.integrity ?? "",
      /^sha512-/,
      `${directory}/package-lock.json:1: ${name} missing SHA512 integrity`
    );
    assert.match(
      entry.resolved ?? "",
      /^https:\/\/registry\.npmjs\.org\//,
      `${directory}/package-lock.json:1: ${name} uses an unreviewed registry`
    );
  }
}
const actions = JSON.parse(readFileSync("scripts/actions-lock.json", "utf8"));
for (const file of readdirSync(".github/workflows")) {
  const text = readFileSync(`.github/workflows/${file}`, "utf8");
  for (const [index, line] of text.split("\n").entries()) {
    const action = line.match(/\buses:\s+(\S+)/)?.[1];
    if (action && !action.startsWith("./")) {
      assert.match(
        action,
        /^[\w./-]+@[a-f0-9]{40}$/,
        `.github/workflows/${file}:${index + 1}: external action must use a full verified SHA`
      );
      const [name, sha] = action.split("@");
      const repository = name.split("/").slice(0, 2).join("/");
      assert.equal(
        sha,
        actions[repository]?.sha,
        `.github/workflows/${file}:${index + 1}: action SHA must match reviewed scripts/actions-lock.json`
      );
    }
  }
  if (file === "ci.yml") {
    assert.doesNotMatch(
      text,
      /pull_request_target|secrets\.|secrets:|write-all|contents: write/,
      `.github/workflows/${file}:1: PR CI must not expose secrets or write permissions`
    );
    assert.match(
      text,
      /permissions:\s*\n\s+contents: read/,
      `.github/workflows/${file}:1: missing read-only permissions`
    );
    assert.doesNotMatch(
      text,
      /continue-on-error|paths-ignore:|paths:/,
      `.github/workflows/${file}:1: required checks may not be ignored or path-filtered`
    );
  }
}
console.log("Lockfile, exact version, registry/integrity and CI pin/permission policy passed.");
