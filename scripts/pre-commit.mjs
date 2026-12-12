import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { resolve } from "node:path";

// Check the exact index, even when the working tree contains unstaged fixes.
const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
process.chdir(root);
mkdirSync(".tools", { recursive: true });
const snapshot = mkdtempSync(resolve(".tools", "staged-"));
try {
  execFileSync("git", ["checkout-index", "--all", `--prefix=${snapshot}/`]);
  for (const directory of [
    "node_modules",
    "web/node_modules",
    "tools/node_modules",
    ".tools/bin",
  ]) {
    mkdirSync(resolve(snapshot, directory, ".."), { recursive: true });
    symlinkSync(resolve(root, directory), resolve(snapshot, directory), "dir");
  }
  const result = spawnSync(process.execPath, ["scripts/verify.mjs", "--snapshot"], {
    cwd: snapshot,
    stdio: "inherit",
  });
  if (result.error || result.status !== 0) {
    console.error(
      "Commit blocked: staged snapshot failed. Fix the reported file/line, run npm run verify, then git add the fix and retry git commit."
    );
    process.exitCode = 1;
  }
} finally {
  rmSync(snapshot, { recursive: true, force: true });
}
