import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changedPages, pageHash, sitemapUrls } from "../lib/index-now.ts";

const page = ({ title = "Deck", text = "Verbs", days = "150", asset = "a1" } = {}) => `<html><head>
<title>${title}</title><meta name="description" content="About"><link href="/_astro/${asset}.css"></head>
<body><header>Menu ${asset}</header><main><h1>${text}</h1><strong class="n" data-days-to="2027-05-14">${days}</strong>
<script>const x = "${asset}";</script></main><footer>${asset}</footer></body></html>`;

describe("index now", () => {
  it("reads every page of the sitemap once and leaves the alternates out", () => {
    const xml = `<url><loc>https://a.b/</loc><xhtml:link href="https://a.b/uk/"/></url><url><loc> https://a.b/uk/ </loc></url><url><loc>https://a.b/</loc></url>`;
    assert.deepEqual(sitemapUrls(xml), ["https://a.b/", "https://a.b/uk/"]);
  });

  it("sees a changed title or text, not a countdown, a new asset name or the shared footer", () => {
    assert.equal(pageHash(page()), pageHash(page({ days: "149", asset: "b2" })));
    assert.notEqual(pageHash(page()), pageHash(page({ text: "Nouns" })));
    assert.notEqual(pageHash(page()), pageHash(page({ title: "Cards" })));
  });

  it("names new, changed and removed pages only", () => {
    const before = { same: "1", edited: "1", gone: "1" };
    assert.deepEqual(changedPages(before, { same: "1", edited: "2", fresh: "1" }), ["edited", "fresh", "gone"]);
    assert.deepEqual(changedPages({}, {}), []);
  });
});
