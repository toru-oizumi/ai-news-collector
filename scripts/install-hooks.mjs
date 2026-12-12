import { execFileSync } from "node:child_process";
import { chmodSync } from "node:fs";

let current = "";
try {
  current = execFileSync("git", ["config", "--local", "--get", "core.hooksPath"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
} catch (error) {
  if (error.status !== 1) throw error;
}
if (current && current !== ".githooks")
  throw new Error(`Existing repo hooksPath ${current}; review before replacing it.`);
chmodSync(".githooks/pre-commit", 0o755);
execFileSync("git", ["config", "--local", "core.hooksPath", ".githooks"]);
console.log(
  "Installed repo-local pre-commit hook. Undo: git config --local --unset core.hooksPath"
);
