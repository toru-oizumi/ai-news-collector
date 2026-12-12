import { parseArgs } from "node:util";
import { collectDiff, readState } from "./collector.js";
import { SOURCES } from "./sources.js";

const { values } = parseArgs({
  options: {
    state: { type: "string", default: ".runtime/diff/state.json" },
    replay: { type: "boolean", default: false },
  },
});
try {
  if (values.replay) {
    // Replay is local only and includes earlier failures and baseline diagnostics.
    console.log(JSON.stringify((await readState(values.state)).runs, null, 2));
  } else {
    const run = await collectDiff(values.state, SOURCES);
    console.log(JSON.stringify(run, null, 2));
    if (run.sources.some((source) => source.status === "failed")) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
