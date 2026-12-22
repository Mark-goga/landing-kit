import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const SCRIPT = fileURLToPath(new URL("./index-now.ts", import.meta.url));
const TSX = fileURLToPath(new URL("../../../node_modules/.bin/tsx", import.meta.url));
const KEY = "0123456789abcdef0123456789abcdef";

const pages = new Map();
let server;
let site;
let dir;
let sent;
let stub;

const indexNow = async (status = 200, args = []) => {
  rmSync(sent, { force: true });
  const env = { ...process.env, NODE_OPTIONS: `--import ${pathToFileURL(stub).href}`, STUB_STATUS: String(status), STUB_SENT: sent };
  const failed = await run(TSX, [SCRIPT, "--site", site, ...args], { cwd: dir, env }).then(
    () => false,
    () => true,
  );
  const urls = existsSync(sent) ? JSON.parse(readFileSync(sent, "utf8")).urlList.map((url) => new URL(url).pathname) : [];
  return { failed, urls: urls.toSorted() };
};

const html = (title) => `<html><head><title>${title}</title></head><body><main>${title}</main></body></html>`;

describe("index now, run by run", { skip: !existsSync(TSX) }, () => {
  before(async () => {
    server = http.createServer((request, response) => {
      if (request.url === `/${KEY}.txt`) return response.end(KEY);
      if (request.url === "/sitemap.xml")
        return response.end([...pages.keys()].map((page) => `<url><loc>${site}${page}</loc></url>`).join(""));
      const page = pages.get(request.url);
      if (page === null) return response.writeHead(500).end();
      return page === undefined ? response.writeHead(404).end() : response.end(page);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    site = `http://127.0.0.1:${server.address().port}`;
    dir = mkdtempSync(path.join(tmpdir(), "indexnow-"));
    sent = path.join(dir, "sent.json");
    stub = path.join(dir, "stub.mjs");
    mkdirSync(path.join(dir, "public"));
    writeFileSync(path.join(dir, "public", `${KEY}.txt`), KEY);
    writeFileSync(
      stub,
      `import { writeFileSync } from "node:fs";
const real = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith("https://api.indexnow.org/")) return real(url, options);
  writeFileSync(process.env.STUB_SENT, options.body);
  return new Response("", { status: Number(process.env.STUB_STATUS) });
};
`,
    );
  });

  after(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("sends new, changed and gone pages once, and keeps what could not be sent", async () => {
    pages.set("/a/", html("a")).set("/b/", html("b"));
    assert.deepEqual(await indexNow(200, ["--dry-run"]), { failed: false, urls: [] });
    assert.deepEqual(await indexNow(), { failed: false, urls: ["/a/", "/b/"] });
    assert.deepEqual(await indexNow(), { failed: false, urls: [] });

    pages.set("/a/", html("a2")).set("/c/", html("c"));
    pages.delete("/b/");
    assert.deepEqual(await indexNow(500), { failed: true, urls: ["/a/", "/b/", "/c/"] });
    assert.deepEqual(await indexNow(), { failed: false, urls: ["/a/", "/b/", "/c/"] });

    pages.set("/c/", null);
    assert.deepEqual(await indexNow(), { failed: false, urls: [] });
    pages.set("/c/", html("c"));
    assert.deepEqual(await indexNow(), { failed: false, urls: [] });
  });
});
