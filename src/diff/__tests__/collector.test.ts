import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectDiff, readState } from "../collector.js";
import { canonicalUrl, type DiffSource, parseClaudeChangelog, parseReleases } from "../sources.js";

const fixture = (name: string) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const source: DiffSource = {
  id: "test-releases",
  url: "https://github.com/example/sdk/releases.atom",
  parse: parseReleases,
};
const time = "2026-12-12T08:00:00.000Z";
let directory: string;
let path: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "collector-diff-"));
  path = join(directory, "state.json");
  // Every test fails on accidental network access.
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("Network forbidden in fixture tests");
    })
  );
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(directory, { recursive: true, force: true });
});

describe("primary source diff collection", () => {
  it("preserves anchors and semantic query parameters, knows only explicit publication dates", async () => {
    const entries = await parseReleases(await fixture("releases.atom"));
    expect(entries[0].url).toBe("https://github.com/example/sdk/releases/tag/v1.0.0#notes");
    expect(entries[0].publishedAt).toBe("2026-12-01T10:00:00.000Z");
    expect(entries[1].publishedAt).toBeNull();
    expect(canonicalUrl("https://example.com/changes?id=1&utm_campaign=x#fix")).toBe(
      "https://example.com/changes?id=1#fix"
    );
    const changelog = await parseClaudeChangelog(await fixture("changelog.md"));
    expect(changelog).toHaveLength(2);
    expect(changelog[0].url).toMatch(/#211$/);
    expect(changelog[1].url).toMatch(/#210$/);
    expect(changelog[0].publishedAt).toBeNull();
    expect(changelog[0].content).toBe("- Fix tool handling.");
    await expect(parseClaudeChangelog("<html>error</html>")).rejects.toThrow();
  });

  it("baselines without output, persists added/updated before-after data, replays without network", async () => {
    const text = await fixture("releases.atom");
    const fetcher = vi.fn(async () => text);
    const first = await collectDiff(path, [source], fetcher, time);
    expect(first.changes).toEqual([]);
    expect(first.sources[0].status).toBe("baseline");
    const repeat = await collectDiff(path, [source], fetcher, time);
    expect(repeat.sources[0]).toMatchObject({ status: "ok", duplicates: 2, changes: 0 });
    const changed = text
      .replace("Added a tool.", "Added two tools.")
      .replace(
        "</feed>",
        '<entry><title>v2</title><link href="https://github.com/example/sdk/releases/tag/v2"/><content>New</content></entry></feed>'
      );
    const next = await collectDiff(path, [source], async () => changed, "2026-12-13T08:00:00.000Z");
    expect(next.changes.map((change) => change.kind)).toEqual(["updated", "added"]);
    expect(next.changes[0].before?.content).toBe("Added a tool.");
    expect(next.changes[0].after).toMatchObject({
      content: "Added two tools.",
      firstObservedAt: time,
      observedAt: next.observedAt,
    });
    const replay = JSON.parse(
      execFileSync(
        process.execPath,
        ["--import", "tsx", "src/diff/main.ts", "--state", path, "--replay"],
        { encoding: "utf8", env: { PATH: process.env.PATH } }
      )
    );
    expect(replay).toEqual((await readState(path)).runs);
    expect(replay[2].changes).toEqual(next.changes);
  });

  it("distinguishes failed fetch/parse/empty from duplicates and baselines a recovered source", async () => {
    const text = await fixture("releases.atom");
    const second = { ...source, id: "second", url: "https://example.com/releases" };
    const first = await collectDiff(
      path,
      [source, second],
      async (url) => {
        if (url === second.url) throw new Error("HTTP 429");
        return text;
      },
      time
    );
    expect(first.sources.map((report) => report.status)).toEqual(["baseline", "failed"]);
    expect((await readState(path)).sources.second).toBeUndefined();
    const recovered = await collectDiff(path, [source, second], async () => text, time);
    expect(recovered.sources.map((report) => report.status)).toEqual(["ok", "baseline"]);
    for (const broken of [
      "<html>broken</html>",
      '<feed xmlns="http://www.w3.org/2005/Atom"><title>Empty</title></feed>',
    ]) {
      const before = (await readState(path)).sources;
      const failed = await collectDiff(path, [source], async () => broken, time);
      expect(failed.sources[0]).toMatchObject({ status: "failed", duplicates: 0, changes: 0 });
      expect((await readState(path)).sources).toEqual(before);
    }
    const moved = await collectDiff(
      path,
      [{ ...source, url: "https://example.com/moved" }],
      async () => text,
      time
    );
    expect(moved.sources[0].status).toBe("failed");
  });

  it("retains seen URLs outside rolling windows and separates changelog anchors", async () => {
    const text = await fixture("changelog.md");
    const changelog = { ...source, parse: parseClaudeChangelog };
    await collectDiff(path, [changelog], async () => text, time);
    await collectDiff(path, [changelog], async () => text.split("## 2.1.0")[0], time);
    const reappeared = await collectDiff(path, [changelog], async () => text, time);
    expect(reappeared.changes).toEqual([]);
    expect(reappeared.sources[0].duplicates).toBe(2);
  });

  it("rejects corrupt state and existing locks without resetting a baseline", async () => {
    await expect(readState(path)).rejects.toThrow();
    await writeFile(path, '{"schemaVersion":1,"sources":{"test":{}},"runs":[]}');
    const fetcher = vi.fn(async () => fixture("releases.atom"));
    await expect(collectDiff(path, [source], fetcher, time)).rejects.toThrow("Corrupt");
    expect(fetcher).not.toHaveBeenCalled();
    await mkdir(`${path}.lock`);
    await expect(collectDiff(path, [source], fetcher, time)).rejects.toThrow();
    expect(await readFile(path, "utf8")).toContain('"test":{}');
  });

  it("ignores rotating GitHub image signatures while detecting actual image/content edits", async () => {
    const text = (await fixture("releases.atom")).replace(
      "Added a tool.",
      '&lt;img src="https://private-user-images.githubusercontent.com/123/image.png?jwt=first"&gt;'
    );
    await collectDiff(path, [source], async () => text, time);
    const repeated = await collectDiff(
      path,
      [source],
      async () => text.replace("jwt=first", "jwt=second"),
      time
    );
    expect(repeated.changes).toEqual([]);
    const edited = await collectDiff(
      path,
      [source],
      async () => text.replace("image.png", "other.png"),
      time
    );
    expect(edited.changes).toHaveLength(1);
  });

  it("rejects a real simultaneous writer, then resumes idempotently", async () => {
    const text = await fixture("releases.atom");
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered: () => void = () => {};
    const locked = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const first = collectDiff(
      path,
      [source],
      async () => {
        entered();
        await gate;
        return text;
      },
      time
    );
    await locked;
    await expect(collectDiff(path, [source], async () => text, time)).rejects.toThrow();
    release();
    await first;
    expect((await collectDiff(path, [source], async () => text, time)).changes).toEqual([]);
  });

  it("recovers a killed writer without losing or repeating a committed change", async () => {
    const text = await fixture("releases.atom");
    await collectDiff(path, [source], async () => text, time);
    const changed = text.replace("Added a tool.", "Added two tools.");
    const script = `
      import { collectDiff } from "./src/diff/collector.ts";
      import { parseReleases } from "./src/diff/sources.ts";
      const source = ${JSON.stringify(source)};
      source.parse = parseReleases;
      await collectDiff(${JSON.stringify(path)}, [source, {...source, id: "wait", url: "https://example.com/wait"}], async (url) => {
        if (url === "https://example.com/wait") { console.log("WAITING"); setInterval(() => {}, 1000); await new Promise(() => {}); }
        return ${JSON.stringify(changed)};
      });`;
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "--input-type=module", "-e", script],
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    try {
      await new Promise<void>((resolve, reject) => {
        child.stdout.on("data", (data) => {
          if (data.toString().includes("WAITING")) resolve();
        });
        child.once("error", reject);
        child.once("exit", () => reject(new Error("Child exited before interruption point")));
      });
      const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
      child.kill("SIGKILL");
      await exited;
      expect((await readState(path)).runs).toHaveLength(1);
      // Explicit stale-lock recovery, only after verifying that the writer is dead.
      await rm(`${path}.lock`, { recursive: true });
      const resumed = await collectDiff(path, [source], async () => changed, time);
      expect(resumed.changes).toHaveLength(1);
      expect((await collectDiff(path, [source], async () => changed, time)).changes).toEqual([]);
    } finally {
      child.kill("SIGKILL");
    }
  });

  it("counts exact in-feed duplicates but rejects conflicting same-URL data", async () => {
    const entry = (await parseReleases(await fixture("releases.atom")))[0];
    const duplicated = { ...source, parse: async () => [entry, entry] };
    const result = await collectDiff(path, [duplicated], async () => "fixture", time);
    expect(result.sources[0]).toMatchObject({ status: "baseline", observed: 1, duplicates: 1 });
    const conflicting = {
      ...source,
      parse: async () => [entry, { ...entry, content: "Conflict" }],
    };
    const failed = await collectDiff(path, [conflicting], async () => "fixture", time);
    expect(failed.sources[0].status).toBe("failed");
  });
});
