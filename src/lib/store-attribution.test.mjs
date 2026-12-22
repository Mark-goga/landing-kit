import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyStoreAttribution,
  CAMPAIGN_STORAGE_KEY,
  campaignFromPage,
  campaignFromSearch,
  campaignFromStorage,
  countedStoreLink,
  isOwnListing,
  visitUtm,
  WEB_APP_LINK_SELECTOR,
  withStoreCampaign,
  withWebAppCampaign,
} from "./store-attribution.ts";

const APP_STORE = "https://apps.apple.com/app/fluxo-learn-remember/id6825772359";
const PLAY = "https://play.google.com/store/apps/details?id=today.fluxo.app";
const OWN = { appStore: `${APP_STORE}?pt=1`, googlePlay: PLAY };
const OTHER_APP = "https://apps.apple.com/ua/app/id1533304985";
const CAMPAIGN = { source: "x", medium: "social", campaign: "x-1117-intro" };

const memoryStorage = (initial = {}) => {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    values,
  };
};

const ORIGIN = "https://fluxo.today";
const WEB_APP = "https://app.fluxo.today/";

// `webAppHrefs` stand for the links marked `data-web-app-link`, whatever their host.
const page = (hrefs, webAppHrefs = [], seoCampaign = null) => {
  const anchors = hrefs.map((href) => ({ href }));
  const webAppAnchors = webAppHrefs.map((href) => ({ href }));
  return {
    anchors,
    webAppAnchors,
    documentElement: { getAttribute: (name) => (name === "data-seo-campaign" ? seoCampaign : null) },
    querySelectorAll: (selector) =>
      selector === WEB_APP_LINK_SELECTOR
        ? webAppAnchors
        : anchors.filter((anchor) => /apps\.apple\.com|play\.google\.com/.test(anchor.href)),
  };
};

describe("campaignFromSearch", () => {
  it("reads the campaign a /go link puts on the landing", () => {
    assert.deepEqual(
      campaignFromSearch("?utm_source=x&utm_medium=social&utm_campaign=x-1117-intro"),
      CAMPAIGN,
    );
  });

  it("needs both a source and a campaign, and refuses values a store would cut or reject", () => {
    assert.equal(campaignFromSearch("?utm_source=x"), null);
    assert.equal(campaignFromSearch("?utm_campaign=x-1"), null);
    assert.equal(campaignFromSearch(`?utm_source=x&utm_campaign=${"a".repeat(41)}`), null);
    assert.equal(campaignFromSearch("?utm_source=x&utm_campaign=has%20space"), null);
    assert.equal(campaignFromSearch(""), null);
  });
});

describe("campaignFromStorage", () => {
  it("reads back what was stored and ignores anything else", () => {
    assert.deepEqual(campaignFromStorage(JSON.stringify(CAMPAIGN)), CAMPAIGN);
    assert.equal(campaignFromStorage("not json"), null);
    assert.equal(campaignFromStorage(JSON.stringify({ source: "x" })), null);
    assert.equal(campaignFromStorage(null), null);
  });
});

describe("withStoreCampaign", () => {
  it("puts the campaign where each store reads it", () => {
    assert.equal(
      withStoreCampaign(`${APP_STORE}?pt=128157357`, CAMPAIGN),
      `${APP_STORE}?pt=128157357&ct=x-1117-intro&mt=8`,
    );
    const play = new URL(withStoreCampaign(PLAY, CAMPAIGN));
    assert.equal(play.searchParams.get("id"), "today.fluxo.app");
    assert.deepEqual(Object.fromEntries(new URLSearchParams(play.searchParams.get("referrer") ?? "")), {
      utm_source: "x",
      utm_medium: "social",
      utm_campaign: "x-1117-intro",
    });
  });

  it("leaves every other link alone and replaces an older campaign", () => {
    assert.equal(withStoreCampaign("https://fluxo.today/blog/", CAMPAIGN), "https://fluxo.today/blog/");
    assert.equal(withStoreCampaign("not a url", CAMPAIGN), "not a url");
    assert.equal(
      new URL(withStoreCampaign(`${APP_STORE}?ct=old`, CAMPAIGN)).searchParams.get("ct"),
      "x-1117-intro",
    );
  });
});

describe("withWebAppCampaign", () => {
  it("puts the campaign on the web app link as plain UTM parameters", () => {
    const url = new URL(withWebAppCampaign(`${WEB_APP}onboarding/sign-in?lang=uk`, CAMPAIGN));
    assert.equal(url.pathname, "/onboarding/sign-in");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      lang: "uk",
      utm_source: "x",
      utm_medium: "social",
      utm_campaign: "x-1117-intro",
    });
  });

  it("drops an older medium when the campaign has none, and leaves a non-URL alone", () => {
    const url = new URL(
      withWebAppCampaign(`${WEB_APP}?utm_medium=old`, { source: "x", medium: null, campaign: "c1" }),
    );
    assert.equal(url.searchParams.has("utm_medium"), false);
    assert.equal(withWebAppCampaign("not a url", CAMPAIGN), "not a url");
  });
});

describe("applyStoreAttribution", () => {
  it("rewrites the store buttons and remembers the campaign for the visit", () => {
    const storage = memoryStorage();
    const doc = page([APP_STORE, PLAY, "https://fluxo.today/"]);

    const applied = applyStoreAttribution(
      { location: { search: "?utm_source=x&utm_medium=social&utm_campaign=x-1117-intro", origin: ORIGIN }, sessionStorage: storage },
      doc,
      OWN,
    );

    assert.deepEqual(applied, CAMPAIGN);
    assert.match(doc.anchors[0].href, /ct=x-1117-intro/);
    assert.match(doc.anchors[1].href, /referrer=/);
    assert.equal(doc.anchors[2].href, "https://fluxo.today/");
    assert.equal(storage.values.get(CAMPAIGN_STORAGE_KEY), JSON.stringify(CAMPAIGN));
  });

  it("rewrites the web app links too", () => {
    const doc = page([], [WEB_APP]);

    applyStoreAttribution(
      { location: { search: "?utm_source=x&utm_campaign=c1", origin: ORIGIN }, sessionStorage: memoryStorage() },
      doc,
      OWN,
    );

    assert.equal(doc.webAppAnchors[0].href, `${WEB_APP}?utm_source=x&utm_campaign=c1`);
  });

  it("uses the campaign of the visit on a later page without one in the URL", () => {
    const storage = memoryStorage({ [CAMPAIGN_STORAGE_KEY]: JSON.stringify(CAMPAIGN) });
    const doc = page([APP_STORE]);

    applyStoreAttribution({ location: { search: "", origin: ORIGIN }, sessionStorage: storage }, doc, OWN);

    assert.match(doc.anchors[0].href, /ct=x-1117-intro/);
  });

  it("changes nothing for a visitor who did not come from a tracked link", () => {
    const doc = page([APP_STORE]);
    assert.equal(applyStoreAttribution({ location: { search: "", origin: ORIGIN }, sessionStorage: memoryStorage() }, doc, OWN), null);
    assert.equal(doc.anchors[0].href, APP_STORE);
  });

  it("still rewrites the page when storage is switched off", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const doc = page([APP_STORE]);
    applyStoreAttribution({ location: { search: "?utm_source=x&utm_campaign=c1", origin: ORIGIN }, sessionStorage: broken }, doc, OWN);
    assert.match(doc.anchors[0].href, /ct=c1/);
  });

  describe("on an SEO page", () => {
    const SLUG = "s-fx-verbs-pl";
    const SEO = { source: "seo", medium: "organic", campaign: SLUG };
    const visit = (options = {}) => ({
      location: { search: options.search ?? "", origin: ORIGIN },
      sessionStorage: options.storage ?? memoryStorage(),
    });

    it("leads the phone's own store through /go and marks the other store directly", () => {
      const ios = page([APP_STORE, PLAY], [WEB_APP], SLUG);
      assert.deepEqual(applyStoreAttribution(visit(), ios, OWN, "ios"), SEO);
      assert.equal(ios.anchors[0].href, `${ORIGIN}/go/${SLUG}/`);
      assert.equal(new URL(ios.anchors[1].href).hostname, "play.google.com");
      assert.equal(ios.webAppAnchors[0].href, `${WEB_APP}?utm_source=seo&utm_medium=organic&utm_campaign=${SLUG}`);

      const android = page([APP_STORE, PLAY], [], SLUG);
      applyStoreAttribution(visit(), android, OWN, "android");
      assert.match(android.anchors[0].href, /ct=s-fx-verbs-pl/);
      assert.equal(android.anchors[1].href, `${ORIGIN}/go/${SLUG}/`);
    });

    it("keeps the direct store links on a computer, with the page's campaign", () => {
      const doc = page([APP_STORE, PLAY], [], SLUG);
      applyStoreAttribution(visit(), doc, OWN, "desktop");
      assert.match(doc.anchors[0].href, /^https:\/\/apps\.apple\.com\/.*ct=s-fx-verbs-pl/);
      assert.match(doc.anchors[1].href, /^https:\/\/play\.google\.com\/.*s-fx-verbs-pl/);
    });

    it("never replaces the campaign of the post the visitor came from", () => {
      const storage = memoryStorage({ [CAMPAIGN_STORAGE_KEY]: JSON.stringify(CAMPAIGN) });
      const later = page([APP_STORE], [], SLUG);
      assert.deepEqual(applyStoreAttribution(visit({ storage }), later, OWN, "ios"), CAMPAIGN);
      assert.match(later.anchors[0].href, /^https:\/\/apps\.apple\.com\/.*ct=x-1117-intro/);

      const first = page([APP_STORE], [], SLUG);
      applyStoreAttribution(visit({ search: "?utm_source=tiktok&utm_campaign=x" }), first, OWN, "ios");
      assert.match(first.anchors[0].href, /ct=x&/);
    });

    it("keeps the campaign of the page the visit started on, also on the next SEO page", () => {
      const storage = memoryStorage();
      applyStoreAttribution(visit({ storage }), page([APP_STORE], [], SLUG), OWN, "ios");
      const download = page([APP_STORE]);
      assert.deepEqual(applyStoreAttribution(visit({ storage }), download, OWN, "ios"), SEO);
      assert.equal(download.anchors[0].href, `${ORIGIN}/go/${SLUG}/`);
      assert.equal(applyStoreAttribution(visit({ storage }), page([], [], "s-fx-nmt"), OWN, "ios")?.campaign, SLUG);
    });

    it("claims no visit that started on a page without a campaign, but a tracked link still does", () => {
      const storage = memoryStorage();
      assert.equal(applyStoreAttribution(visit({ storage }), page([APP_STORE]), OWN, "ios"), null);
      const later = page([APP_STORE], [], SLUG);
      assert.equal(applyStoreAttribution(visit({ storage }), later, OWN, "ios"), null);
      assert.equal(later.anchors[0].href, APP_STORE);
      assert.deepEqual(visitUtm({ sessionStorage: storage }), { utm_source: "site", utm_campaign: "none" });
      const tracked = applyStoreAttribution(visit({ storage, search: "?utm_source=x&utm_campaign=c1" }), page([]), OWN, "ios");
      assert.equal(tracked?.campaign, "c1");
    });

    it("leaves links to other apps as they are", () => {
      const doc = page([OTHER_APP, APP_STORE], [], SLUG);
      applyStoreAttribution(visit(), doc, OWN, "ios");
      assert.equal(doc.anchors[0].href, OTHER_APP);
      assert.equal(doc.anchors[1].href, `${ORIGIN}/go/${SLUG}/`);
      assert.equal(isOwnListing(PLAY, OWN), true);
      assert.equal(isOwnListing("https://play.google.com/store/apps/details?id=other.app", OWN), false);
      assert.equal(isOwnListing("https://apps.apple.com/ua/charts", OWN), false);
    });

    it("gives the campaign of the visit to a code the visitor takes into the app", () => {
      const storage = memoryStorage();
      assert.equal(visitUtm({ sessionStorage: storage }), undefined);
      applyStoreAttribution(visit({ storage }), page([], [], SLUG), OWN, "ios");
      assert.deepEqual(visitUtm({ sessionStorage: storage }), { utm_source: "seo", utm_medium: "organic", utm_campaign: SLUG });
    });

    it("refuses a slug a store would cut and never counts a social link twice", () => {
      assert.equal(campaignFromPage("a".repeat(41)), null);
      assert.equal(campaignFromPage(null), null);
      assert.equal(countedStoreLink(APP_STORE, CAMPAIGN, "ios", ORIGIN), null);
    });
  });
});
