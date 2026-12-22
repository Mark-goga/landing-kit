import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { goPath, seoLinkProblems } from "./seo-links.ts";

const link = { slug: "s-fx-verbs-pl", landingPath: "/pl/fiszki/verbs/", note: "Irregular verbs · pl" };

describe("seo links", () => {
  it("accepts a sound list", () => {
    assert.deepEqual(seoLinkProblems([link, { ...link, slug: "s-dz-503020-en" }]), []);
    assert.equal(goPath(link.slug), "/go/s-fx-verbs-pl/");
  });

  it("names a long, foreign, repeated slug and a path that is not a page", () => {
    assert.equal(seoLinkProblems([{ ...link, slug: `s-fx-${"a".repeat(26)}` }]).length, 1);
    assert.equal(seoLinkProblems([{ ...link, slug: "verbs-pl" }]).length, 1);
    assert.equal(seoLinkProblems([{ ...link, slug: "s-fx-" }]).length, 1);
    assert.equal(seoLinkProblems([link, link]).length, 1);
    assert.equal(seoLinkProblems([{ ...link, landingPath: "pl/fiszki" }]).length, 1);
  });
});
