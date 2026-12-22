import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyStoreAttribution, WEB_APP_LINK_SELECTOR } from "./store-attribution.ts";

const ORIGIN = "https://fluxo.today";
const APP_STORE = "https://apps.apple.com/app/fluxo/id6825772359";
const PLAY = "https://play.google.com/store/apps/details?id=today.fluxo.app";
const OTHER = "https://apps.apple.com/ua/app/id1533304985";
const WEB = "https://app.fluxo.today/";
const OWN = { appStore: APP_STORE, googlePlay: PLAY };

const PAGES = [
  { slug: "s-fx-nmt", search: "" },
  { slug: "s-fx-verbs-pl", search: "" },
  { slug: null, search: "" },
  { slug: "s-fx-nmt", search: "?utm_source=tiktok&utm_medium=social&utm_campaign=tt-1" },
  { slug: null, search: "?utm_source=x&utm_campaign=x-1" },
];

const socialOf = (search) => {
  const params = new URLSearchParams(search);
  const source = params.get("utm_source");
  return source ? { source, campaign: params.get("utm_campaign") } : null;
};

const visit = (page, storage, platform) => {
  const anchors = [APP_STORE, PLAY, OTHER].map((href) => ({ href }));
  const web = [{ href: WEB }];
  applyStoreAttribution(
    { location: { search: page.search, origin: ORIGIN }, sessionStorage: storage },
    { documentElement: { getAttribute: () => page.slug }, querySelectorAll: (selector) => (selector === WEB_APP_LINK_SELECTOR ? web : anchors) },
    OWN,
    platform,
  );
  return { appStore: anchors[0].href, play: anchors[1].href, other: anchors[2].href, web: web[0].href };
};

const playCampaign = (href) => new URLSearchParams(new URL(href).searchParams.get("referrer") ?? "").get("utm_campaign");

const check = (links, campaign, source, platform, counted, label) => {
  if (counted && platform === "ios") assert.equal(links.appStore, `${ORIGIN}/go/${campaign}/`, label);
  else assert.equal(new URL(links.appStore).searchParams.get("ct"), campaign, label);
  if (counted && platform === "android") assert.equal(links.play, `${ORIGIN}/go/${campaign}/`, label);
  else assert.equal(playCampaign(links.play), campaign, label);
  assert.equal(new URL(links.web).searchParams.get("utm_source"), source, label);
  assert.equal(new URL(links.web).searchParams.get("utm_campaign"), campaign, label);
};

const sequences = (length) => (length === 0 ? [[]] : sequences(length - 1).flatMap((head) => PAGES.map((page) => [...head, page])));

describe("campaign over a whole visit", () => {
  it("names the last tracked link, else the SEO page the visit started on, over every short visit", () => {
    const all = [1, 2, 3, 4].flatMap(sequences);
    ["ios", "android", "desktop"].forEach((platform) =>
      all.forEach((pages) => {
        const store = new Map();
        const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
        pages.reduce(
          (state, page) => {
            const tracked = socialOf(page.search);
            const landed = page.slug ? { source: "seo", campaign: page.slug } : null;
            const first = tracked ?? (state.started ? state.first : landed);
            const links = visit(page, storage, platform);
            const label = `${platform} ${JSON.stringify(pages)}`;
            assert.equal(links.other, OTHER, label);
            if (first) check(links, first.campaign, first.source, platform, first.source === "seo", label);
            else assert.deepEqual(links, { appStore: APP_STORE, play: PLAY, other: OTHER, web: WEB }, label);
            return { first, started: true };
          },
          { first: null, started: false },
        );
      }),
    );
  });

  it("gives the same links when it runs twice on one page", () => {
    ["ios", "android", "desktop"].forEach((platform) => {
      const anchors = [APP_STORE, PLAY].map((href) => ({ href }));
      const doc = { documentElement: { getAttribute: () => "s-fx-nmt" }, querySelectorAll: (selector) => (selector === WEB_APP_LINK_SELECTOR ? [] : anchors) };
      const win = { location: { search: "", origin: ORIGIN }, sessionStorage: { getItem: () => null, setItem: () => undefined } };
      applyStoreAttribution(win, doc, OWN, platform);
      const first = anchors.map((anchor) => anchor.href);
      applyStoreAttribution(win, doc, OWN, platform);
      assert.deepEqual(anchors.map((anchor) => anchor.href), first);
    });
  });
});
