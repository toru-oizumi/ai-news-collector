import { load } from "cheerio";
import Parser from "rss-parser";

export interface Entry {
  url: string;
  title: string;
  publishedAt: string | null;
  content: string;
}
export interface DiffSource {
  id: string;
  url: string;
  parse(text: string): Promise<Entry[]>;
}
const parser = new Parser<Record<string, never>, { explicitPublished?: string }>({
  customFields: { item: [["published", "explicitPublished"]] },
});

/** Keep semantic fragments and queries; remove only known tracking parameters. */
export function canonicalUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("Expected a public HTTPS source URL");
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith("utm_") || ["fbclid", "gclid"].includes(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.toString();
}

/** GitHub signs embedded release images anew on every GET; that is not a release edit. */
function stableReleaseContent(html: string): string {
  const $ = load(html, {}, false);
  $("a[href], img[src]").each((_, element) => {
    for (const attribute of ["href", "src"]) {
      const value = $(element).attr(attribute);
      if (!value?.startsWith("https://private-user-images.githubusercontent.com/")) continue;
      const url = new URL(value);
      url.searchParams.delete("jwt");
      $(element).attr(attribute, url.toString());
    }
  });
  return $.html().trim();
}

export async function parseReleases(text: string): Promise<Entry[]> {
  const feed = await parser.parseString(text);
  return feed.items.map((item) => {
    if (!item.link || !item.title) throw new Error("Release missing URL/title");
    // Atom updated is not evidence of publication (rss-parser otherwise falls back to it).
    const date = item.explicitPublished;
    return {
      url: canonicalUrl(item.link),
      title: item.title.trim(),
      publishedAt: date && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString() : null,
      content: stableReleaseContent(item.content ?? item.contentSnippet ?? ""),
    };
  });
}

const changelogUrl = "https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md";
export async function parseClaudeChangelog(text: string): Promise<Entry[]> {
  // This official changelog uses version headings without publication dates.
  // Reject unknown heading formats rather than silently baselining a broken scrape.
  const sections = [...text.matchAll(/^## (\d+\.\d+\.\d+)[ \t]*\r?$/gm)];
  if (!sections.length) throw new Error("No supported changelog version headings");
  return sections.map((match, index) => ({
    url: `${changelogUrl}#${match[1].replaceAll(".", "")}`,
    title: `Claude Code ${match[1]}`,
    publishedAt: null,
    content: text.slice((match.index ?? 0) + match[0].length, sections[index + 1]?.index).trim(),
  }));
}

/** Explicit opt-in list; no discovery, ranking, credentials or model calls. */
export const SOURCES: DiffSource[] = [
  {
    id: "openai-python-releases",
    url: "https://github.com/openai/openai-python/releases.atom",
    parse: parseReleases,
  },
  {
    id: "ollama-releases",
    url: "https://github.com/ollama/ollama/releases.atom",
    parse: parseReleases,
  },
  {
    id: "claude-code-changelog",
    url: "https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md",
    parse: parseClaudeChangelog,
  },
];

export async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
    headers: {
      "User-Agent": "ai-news-collector-diff/1.0",
      Accept: "application/atom+xml, text/plain",
    },
    redirect: "error",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (!response.body) throw new Error("Empty response body");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 2_000_000) throw new Error("Source exceeds 2 MB limit");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks).toString("utf8");
}
