import { createHash } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { atomicJson } from "../runtime/reports.js";
import { type DiffSource, type Entry, canonicalUrl, fetchText } from "./sources.js";

interface Snapshot extends Entry {
  fingerprint: string;
  firstObservedAt: string;
  observedAt: string;
}
export interface Change {
  source: string;
  kind: "added" | "updated";
  observedAt: string;
  before: Snapshot | null;
  after: Snapshot;
}
interface SourceState {
  sourceUrl: string;
  entries: Record<string, Snapshot>;
}
export interface SourceReport {
  source: string;
  status: "baseline" | "ok" | "failed";
  observed: number;
  duplicates: number;
  changes: number;
  error?: string;
}
interface Run {
  observedAt: string;
  sources: SourceReport[];
  changes: Change[];
}
interface State {
  schemaVersion: 1;
  sources: Record<string, SourceState>;
  runs: Run[];
}

export async function readState(path: string, initialize = false): Promise<State> {
  try {
    const state = JSON.parse(await readFile(path, "utf8"));
    if (
      state.schemaVersion !== 1 ||
      !state.sources ||
      typeof state.sources !== "object" ||
      Array.isArray(state.sources) ||
      !Array.isArray(state.runs)
    )
      throw new Error("Unsupported or corrupt diff state");
    // Do not interpret a damaged checkpoint as a fresh installation.
    for (const source of Object.values(state.sources) as SourceState[]) {
      if (
        !source.sourceUrl ||
        !source.entries ||
        typeof source.entries !== "object" ||
        Array.isArray(source.entries)
      )
        throw new Error("Corrupt diff source state");
      for (const entry of Object.values(source.entries)) {
        if (!entry.url || !entry.fingerprint || !entry.firstObservedAt || !entry.observedAt)
          throw new Error("Corrupt diff entry state");
      }
    }
    return state;
  } catch (error) {
    if (initialize && (error as NodeJS.ErrnoException).code === "ENOENT")
      return { schemaVersion: 1, sources: {}, runs: [] };
    throw error;
  }
}

/** One atomic checkpoint contains both dedup state and replayable changes. */
export async function collectDiff(
  path: string,
  sources: DiffSource[],
  fetcher = fetchText,
  observedAt = new Date().toISOString()
): Promise<Run> {
  if (new Set(sources.map((source) => source.id)).size !== sources.length)
    throw new Error("Duplicate source IDs");
  await mkdir(dirname(path), { recursive: true });
  const lock = `${path}.lock`;
  await mkdir(lock); // fail closed on simultaneous runs, even across processes
  try {
    const state = await readState(path, true);
    const run: Run = { observedAt, sources: [], changes: [] };
    for (const source of sources) {
      try {
        const previous = state.sources[source.id];
        if (previous && previous.sourceUrl !== source.url)
          throw new Error("Source URL changed; use a new source ID or review a new baseline");
        const items = await source.parse(await fetcher(source.url));
        if (!items.length) throw new Error("Empty source; baseline/state preserved");
        const unique = new Map<string, Entry>();
        for (const item of items) {
          const url = canonicalUrl(item.url);
          if (!item.title.trim()) throw new Error("Entry missing title");
          const entry = { ...item, url };
          const duplicate = unique.get(url);
          if (duplicate && JSON.stringify(duplicate) !== JSON.stringify(entry))
            throw new Error("Conflicting entries for the same URL");
          unique.set(url, entry);
        }
        // Retain entries that fall out of rolling feeds, so reappearance is a duplicate.
        const entries = { ...previous?.entries };
        const changes: Change[] = [];
        let duplicates = items.length - unique.size;
        for (const [url, item] of unique) {
          const fingerprint = createHash("sha256")
            .update(JSON.stringify([item.title, item.publishedAt, item.content]))
            .digest("hex");
          const before = entries[url];
          const after: Snapshot = {
            ...item,
            fingerprint,
            firstObservedAt: before?.firstObservedAt ?? observedAt,
            observedAt,
          };
          entries[url] = after;
          if (before?.fingerprint === fingerprint) duplicates++;
          else if (previous)
            changes.push({
              source: source.id,
              kind: before ? "updated" : "added",
              observedAt,
              before: before ?? null,
              after,
            });
        }
        state.sources[source.id] = { sourceUrl: source.url, entries };
        run.changes.push(...changes);
        run.sources.push({
          source: source.id,
          status: previous ? "ok" : "baseline",
          observed: unique.size,
          duplicates,
          changes: changes.length,
        });
      } catch (error) {
        run.sources.push({
          source: source.id,
          status: "failed",
          observed: 0,
          duplicates: 0,
          changes: 0,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    state.runs.push(run);
    await atomicJson(path, state);
    return run;
  } finally {
    await rm(lock, { recursive: true });
  }
}
