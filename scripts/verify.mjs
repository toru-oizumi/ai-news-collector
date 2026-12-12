import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";

const args = new Set(process.argv.slice(2));
for (const arg of args)
  if (!["--changed", "--online", "--snapshot"].includes(arg))
    throw new Error(`Unknown verification option ${arg}`);
const rerunFlags = ["--changed", "--online"].filter((flag) => args.has(flag));
const rerun = `npm run verify${rerunFlags.length ? ` -- ${rerunFlags.join(" ")}` : ""}`;
function run(command, argv, cwd = ".") {
  console.log(`\n[verify] ${command} ${argv.join(" ")}`);
  const result = spawnSync(command, argv, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${command} failed (${result.status ?? result.error?.message}). Fix the file/line above; rerun: ${rerun}`
    );
  }
}
function tool(name) {
  const lock = JSON.parse(readFileSync("scripts/tools-lock.json", "utf8"))[name];
  const path = `.tools/bin/${name}`;
  if (!existsSync(path)) throw new Error(`${path}:1: missing pinned tool; run npm run setup:tools`);
  const version = execFileSync(path, [name === "gitleaks" ? "version" : "-version"], {
    encoding: "utf8",
  });
  if (!version.includes(lock.version))
    throw new Error(`${path}:1: wrong tool version; run npm run setup:tools`);
  return path;
}
try {
  if (process.version !== "v26.15.0")
    throw new Error(
      `.node-version:1: expected Node 26.15.0; got ${process.version}. Select the pinned runtime.`
    );
  if (execFileSync("npm", ["--version"], { encoding: "utf8" }).trim() !== "12.2.3")
    throw new Error(
      "package.json:1: expected npm 12.2.3; run npm ci --prefix tools --ignore-scripts and prepend tools/node_modules/.bin to PATH"
    );
  let changed = [];
  if (args.has("--changed")) {
    changed = [
      ...new Set([
        ...execFileSync("git", ["diff", "--name-only", "HEAD", "-z"], { encoding: "utf8" }).split(
          "\0"
        ),
        ...execFileSync("git", ["ls-files", "--others", "--exclude-standard", "-z"], {
          encoding: "utf8",
        }).split("\0"),
      ]),
    ].filter((file) => file && existsSync(file));
    if (!changed.length) {
      console.log("No edited files to check.");
      process.exit(0);
    }
    console.log(`[verify] Edited files: ${changed.join(", ")}`);
  }
  run(process.execPath, ["scripts/policy.mjs"]);
  for (const file of readdirSync("scripts").filter((file) => file.endsWith(".mjs")))
    run(process.execPath, ["--check", `scripts/${file}`]);
  const checkFiles = changed.filter(
    (file) => /\.(ts|mjs|json)$/.test(file) && !file.endsWith("package-lock.json")
  );
  if (!args.has("--changed") || checkFiles.length)
    run("node_modules/.bin/biome", [
      "check",
      "--error-on-warnings",
      ...(args.has("--snapshot") ? ["--vcs-enabled=false"] : []),
      ...(args.has("--changed") ? checkFiles : ["."]),
    ]);
  run("npm", ["run", "typecheck"]);
  run("npm", ["run", "test:run"]);
  run("npm", ["run", "lint:md"]);
  if (
    !args.has("--changed") ||
    changed.some((file) => file.startsWith(".github/") || file.startsWith("scripts/"))
  )
    run(tool("actionlint"), [
      "-shellcheck=",
      "-pyflakes=",
      ...readdirSync(".github/workflows").map((file) => `.github/workflows/${file}`),
    ]);
  run(tool("gitleaks"), ["dir", ".", "--redact", "--no-banner", "--log-level", "warn"]);
  if (!args.has("--snapshot") && !args.has("--changed"))
    run(tool("gitleaks"), [
      "git",
      ".",
      "--log-opts=--all",
      "--redact",
      "--no-banner",
      "--log-level",
      "warn",
    ]);
  if (!args.has("--changed") || changed.some((file) => file.startsWith("web/"))) {
    const dataPath = "web/src/data/articles.json";
    const original = existsSync(dataPath) ? readFileSync(dataPath) : null;
    try {
      copyFileSync("web/src/data/articles.fixture.json", dataPath);
      run("npm", ["run", "format:check"], "web");
      run("npm", ["run", "check"], "web");
      run("npm", ["run", "check:worker"], "web");
      run("npm", ["test"], "web");
      run("npm", ["run", "build"], "web");
    } finally {
      if (original) writeFileSync(dataPath, original);
      else rmSync(dataPath, { force: true });
    }
  }
  if (args.has("--online")) {
    for (const directory of [".", "web", "tools"])
      run("npm", ["audit", "--audit-level=low"], directory);
  }
  console.log("\n[verify] All required checks passed.");
} catch (error) {
  console.error(`[verify] ${error.message}\nRe-run: ${rerun}`);
  process.exitCode = 1;
}
