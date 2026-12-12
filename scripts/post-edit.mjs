import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));

// Manual fallback uses the same command when project hooks cannot fire in cloud orchestration.
const result = spawnSync("npm", ["run", "verify", "--", "--changed"], {
  encoding: "utf8",
  maxBuffer: 2_000_000,
});
if (result.error || result.status !== 0) {
  const feedback =
    `${result.error?.message ?? ""}\n${result.stdout ?? ""}\n${result.stderr ?? ""}`.slice(-12_000);
  console.log(
    JSON.stringify({
      decision: "block",
      reason: "Edited files failed verification; fix and rerun npm run verify -- --changed.",
      hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: feedback },
    })
  );
  process.exitCode = 2;
}
