import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";

if (process.platform !== "linux" || process.arch !== "x64") {
  throw new Error(
    "Pinned tool downloads currently support Linux x64; use that environment for verification."
  );
}
const tools = JSON.parse(await readFile(new URL("./tools-lock.json", import.meta.url), "utf8"));
await mkdir(".tools/bin", { recursive: true });
for (const [name, tool] of Object.entries(tools)) {
  const response = await fetch(tool.url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== tool.sha256)
    throw new Error(`${name}: SHA256 mismatch`);
  const archive = `.tools/${name}.tar.gz`;
  await writeFile(archive, bytes);
  execFileSync("tar", ["-xzf", archive, "-C", ".tools/bin", name]);
  await rm(archive);
  console.log(`${name} ${tool.version}: verified official release SHA256`);
}
