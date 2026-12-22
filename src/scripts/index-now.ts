#!/usr/bin/env tsx
// npm run indexnow — tells the IndexNow search engines (Bing, Yandex, Seznam, Naver) which pages of
// the live site are new, changed or gone since the last run. CI runs it after every production
// deploy (landing-kit .github/workflows/index-now.yml) and keeps the state file between runs;
// without a state file every page of the sitemap is sent once.
//
//   npm run indexnow -- --dry-run     what would be sent; sends and writes nothing
//
// Args: --site <https://the live site> [--state <file with the last run's page hashes>] [--dry-run].
// The key is the file public/<key>.txt, which the live site must serve.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";
import { z } from "zod";
import { changedPages, pageHash, sitemapUrls, type PageHashes } from "../lib/index-now";

const ENDPOINT = "https://api.indexnow.org/indexnow";
const URLS_MAX = 10_000;
const PARALLEL = 8;
const KEY_FILE = /^([a-f0-9]{32})\.txt$/;
const USER_AGENT = "landing-kit-indexnow/1.0";

const { values } = parseArgs({
  options: {
    site: { type: "string" },
    state: { type: "string", default: ".indexnow/pages.json" },
    "dry-run": { type: "boolean", default: false },
  },
});

const site = z.url().parse(values.site).replace(/\/+$/, "");
const host = new URL(site).host;
const stateFile = path.resolve(values.state);

const get = (url: string) => fetch(url, { headers: { "User-Agent": USER_AGENT }, redirect: "manual" });

const readKey = async (): Promise<string> => {
  const key = readdirSync(path.resolve("public")).map((file) => KEY_FILE.exec(file)?.[1]).find(Boolean);
  if (!key) throw new Error("public/ has no IndexNow key file (<32 hex characters>.txt)");
  const response = await get(`${site}/${key}.txt`);
  if (!response.ok || (await response.text()).trim() !== key) throw new Error(`${site}/${key}.txt does not serve the key`);
  return key;
};

const readState = (): PageHashes =>
  existsSync(stateFile) ? z.record(z.string(), z.string()).parse(JSON.parse(readFileSync(stateFile, "utf8"))) : {};

/** The hash of every page; a page that fails to load keeps its last hash, so it is not reported. */
const hashPages = async (urls: readonly string[], before: PageHashes): Promise<PageHashes> => {
  const queue = [...urls];
  const hashes = new Map<string, string>();
  const worker = async (): Promise<void> => {
    const url = queue.shift();
    if (url === undefined) return;
    const response = await get(url).catch(() => null);
    if (response?.ok) hashes.set(url, pageHash(await response.text()));
    else {
      process.stderr.write(`${url} answered ${response?.status ?? "nothing"}, skipped\n`);
      if (before[url] !== undefined) hashes.set(url, before[url]);
    }
    return worker();
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return Object.fromEntries(urls.flatMap((url) => (hashes.has(url) ? [[url, hashes.get(url) ?? ""]] : [])));
};

const submit = async (key: string, urlList: readonly string[]): Promise<void> => {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host, key, keyLocation: `${site}/${key}.txt`, urlList }),
  });
  if (!response.ok) throw new Error(`IndexNow answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
};

const run = async (): Promise<void> => {
  const key = await readKey();
  const sitemap = await get(`${site}/sitemap.xml`);
  if (!sitemap.ok) throw new Error(`${site}/sitemap.xml answered ${sitemap.status}`);
  const urls = sitemapUrls(await sitemap.text()).filter((url) => new URL(url).host === host);
  if (urls.length === 0) throw new Error(`${site}/sitemap.xml lists no page of ${host}`);
  const before = readState();
  const after = await hashPages(urls, before);
  const changed = changedPages(before, after).slice(0, URLS_MAX);
  process.stdout.write(`${host}: ${urls.length} pages in the sitemap, ${changed.length} new, changed or gone\n`);
  process.stdout.write(changed.map((url) => `  ${url}\n`).join(""));
  if (values["dry-run"]) return;
  if (changed.length > 0) await submit(key, changed);
  mkdirSync(path.dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, `${JSON.stringify(after, null, 2)}\n`);
  process.stdout.write(changed.length > 0 ? "sent to IndexNow\n" : "nothing to send\n");
};

run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
