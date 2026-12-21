import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pageAlternates, pageRegistryProblems, pageSitemapUrls, pageTranslations } from "./page-registry.ts";

const urlOf = (path) => `https://dzing.money${path}`;

const PAGES = [
  { path: "/50-30-20-budget-calculator/", group: "50-30-20", locale: "en", priority: "0.8" },
  { path: "/uk/kalkuliator-biudzhetu-50-30-20/", group: "50-30-20", locale: "uk", priority: "0.8" },
  { path: "/de/haushaltsbuch-vorlage/", group: "haushaltsbuch", locale: "de", priority: "0.7", changefreq: "monthly" },
];

describe("page registry", () => {
  it("names every language of a group and points x-default at the English page", () => {
    assert.deepEqual(pageAlternates(PAGES, PAGES[1], urlOf), [
      { hreflang: "en", href: "https://dzing.money/50-30-20-budget-calculator/" },
      { hreflang: "uk", href: "https://dzing.money/uk/kalkuliator-biudzhetu-50-30-20/" },
      { hreflang: "x-default", href: "https://dzing.money/50-30-20-budget-calculator/" },
    ]);
  });

  it("points x-default at the only page of a group without English", () => {
    assert.deepEqual(pageAlternates(PAGES, PAGES[2], urlOf).at(-1), {
      hreflang: "x-default",
      href: "https://dzing.money/de/haushaltsbuch-vorlage/",
    });
  });

  it("gives the language switcher the path of each version", () => {
    assert.deepEqual(pageTranslations(PAGES, PAGES[0]), {
      en: "/50-30-20-budget-calculator/",
      uk: "/uk/kalkuliator-biudzhetu-50-30-20/",
    });
  });

  it("lists every page in the sitemap with the alternates of its group", () => {
    const xml = pageSitemapUrls(PAGES, urlOf);
    assert.equal(xml.match(/<url>/g)?.length, 3);
    assert.equal(xml.match(/hreflang="x-default"/g)?.length, 3);
    assert.match(xml, /<loc>https:\/\/dzing.money\/de\/haushaltsbuch-vorlage\/<\/loc>\n    <changefreq>monthly<\/changefreq>/);
  });

  it("finds a path listed twice and a group with two pages in one language", () => {
    assert.deepEqual(pageRegistryProblems(PAGES), []);
    assert.deepEqual(pageRegistryProblems([...PAGES, { ...PAGES[0] }]), [
      "/50-30-20-budget-calculator/ is listed twice",
      "50-30-20 has two en pages",
    ]);
  });
});
