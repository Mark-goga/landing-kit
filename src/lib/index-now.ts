import { createHash } from "node:crypto";

/**
 * What scripts/index-now.ts tells the IndexNow search engines (Bing, which ChatGPT searches with,
 * and others) after a deploy: only the pages whose own text changed since the last run.
 */
export type PageHashes = Readonly<Record<string, string>>;

/** The numbers the build writes from today's date (days to the exam, cards a day) are not a change. */
const DATED_NUMBER = /<([a-z][a-z0-9]*)\b[^>]*\sdata-(?:days-to|per-day)\b[^>]*>[^<]*<\/\1>/gi;

const firstMatch = (html: string, pattern: RegExp): string => pattern.exec(html)?.[1] ?? "";

export const sitemapUrls = (xml: string): string[] =>
  [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => match[1]))];

/** The page's title, description and own text, without the shared header, footer and asset names. */
export function pageHash(html: string): string {
  const main = firstMatch(html, /<main\b[^>]*>([\s\S]*)<\/main>/i) || firstMatch(html, /<body\b[^>]*>([\s\S]*)<\/body>/i);
  const text = main
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(DATED_NUMBER, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const title = firstMatch(html, /<title>([\s\S]*?)<\/title>/i);
  const description = firstMatch(html, /<meta\s+name="description"\s+content="([^"]*)"/i);
  return createHash("sha256").update([title, description, text].join("\n")).digest("hex");
}

/** New pages, pages whose text changed and pages that left the sitemap. */
export function changedPages(before: PageHashes, after: PageHashes): string[] {
  return [
    ...Object.keys(after).filter((url) => before[url] !== after[url]),
    ...Object.keys(before).filter((url) => !(url in after)),
  ];
}
