/**
 * Carries the campaign of a tracked social link (`/go/<slug>` lands here with
 * `utm_source` + `utm_campaign`) onto every App Store and Google Play button, so a
 * visitor who arrives from a post and installs is attributed to that post:
 * App Store reads `ct` (with the provider token `pt` the listing URL may carry),
 * Google Play reads `referrer`, which the app hands back through Install Referrer.
 * Links into the landing's web app (marked `data-web-app-link`) get the campaign as
 * plain `utm_*` parameters, which the web app reads on its first load.
 *
 * The campaign is kept in sessionStorage for the visit, so a visitor who opens a
 * blog post first and the store second still carries it.
 *
 * An SEO page (one with `data-seo-campaign` on `<html>`, see lib/pages/seo-links.ts) gives
 * its own campaign to a visitor whose visit starts there. The page the visit started on keeps it:
 * later SEO pages, Download and the home page all carry the first one, and a visit that started on
 * a page without a campaign (home, blog) stays without one. Only a tracked link opened later
 * (`utm_*` in the URL) replaces it. For an SEO campaign the phone's own store button leads through `/go/<slug>/`, which counts the
 * click and opens the store with the same campaign.
 */
import { goPath } from "./pages/seo-links.ts";
import { detectPlatform, type Platform } from "./platform.ts";

export type StoreCampaign = {
  source: string;
  medium: string | null;
  campaign: string;
};

export const CAMPAIGN_STORAGE_KEY = "store-campaign";

/** What the storage holds for a visit that started on a page without a campaign. */
export const UNMARKED_VISIT = "none";

const SITE_SOURCE = "site";

/** App Store Connect keeps at most 40 characters of a campaign token. */
const CAMPAIGN_VALUE = /^[A-Za-z0-9._-]{1,40}$/;

/** Marks a link into the landing's web app, whatever host it lives on. */
export const WEB_APP_LINK_SELECTOR = "a[data-web-app-link]";

/** Marks a link that only cites a store page (a source, a list of reviews): it stays as written. */
export const STORE_SOURCE_ATTRIBUTE = "data-store-source";

/** The attribute of `<html>` that names the campaign of an SEO page. */
export const SEO_CAMPAIGN_ATTRIBUTE = "data-seo-campaign";

const SEO_SOURCE = "seo";

const APP_STORE_HOST = "apps.apple.com";
const GOOGLE_PLAY_HOST = "play.google.com";

const STORE_LINK_SELECTOR = [APP_STORE_HOST, GOOGLE_PLAY_HOST]
  .map((host) => `a[href*="${host}"]:not([${STORE_SOURCE_ATTRIBUTE}])`)
  .join(", ");

const cleanValue = (value: string | null): string | null => {
  const trimmed = value?.trim() ?? "";
  return CAMPAIGN_VALUE.test(trimmed) ? trimmed : null;
};

/** The campaign of a page URL query, or null when it carries no valid one. */
export function campaignFromSearch(search: string): StoreCampaign | null {
  const params = new URLSearchParams(search);
  const source = cleanValue(params.get("utm_source"));
  const campaign = cleanValue(params.get("utm_campaign"));
  if (!source || !campaign) return null;
  return { source, medium: cleanValue(params.get("utm_medium")), campaign };
}

/** A campaign read back from storage; anything that does not parse is ignored. */
export function campaignFromStorage(raw: string | null): StoreCampaign | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    const query = new URLSearchParams();
    if (typeof record.source === "string") query.set("utm_source", record.source);
    if (typeof record.campaign === "string") query.set("utm_campaign", record.campaign);
    if (typeof record.medium === "string") query.set("utm_medium", record.medium);
    return campaignFromSearch(query.toString());
  } catch {
    return null;
  }
}

/** The store link with the campaign put where that store reads it; other links unchanged. */
export function withStoreCampaign(href: string, campaign: StoreCampaign): string {
  if (!URL.canParse(href)) return href;
  const url = new URL(href);
  const host = url.hostname.toLowerCase();
  if (host === APP_STORE_HOST) {
    url.searchParams.set("ct", campaign.campaign);
    if (!url.searchParams.has("mt")) url.searchParams.set("mt", "8");
    return url.toString();
  }
  if (host === GOOGLE_PLAY_HOST) {
    const referrer = new URLSearchParams({
      utm_source: campaign.source,
      ...(campaign.medium ? { utm_medium: campaign.medium } : {}),
      utm_campaign: campaign.campaign,
    });
    url.searchParams.set("referrer", referrer.toString());
    return url.toString();
  }
  return href;
}

/** The web app link with the campaign as `utm_*` parameters, replacing older ones. */
export function withWebAppCampaign(href: string, campaign: StoreCampaign): string {
  if (!URL.canParse(href)) return href;
  const url = new URL(href);
  url.searchParams.set("utm_source", campaign.source);
  if (campaign.medium) url.searchParams.set("utm_medium", campaign.medium);
  else url.searchParams.delete("utm_medium");
  url.searchParams.set("utm_campaign", campaign.campaign);
  return url.toString();
}

/** The site's own app in the stores (`storeLinks` of `@site/config/stores`). */
export type OwnListing = { readonly appStore: string; readonly googlePlay: string };

/** What tells one app from another in a store link: `id123` in the App Store, `?id=` in Google Play. */
const appOf = (href: string): string | null => {
  if (!URL.canParse(href)) return null;
  const url = new URL(href);
  const host = url.hostname.toLowerCase();
  if (host === APP_STORE_HOST) return /\/(id\d+)/.exec(url.pathname)?.[1] ?? null;
  return host === GOOGLE_PLAY_HOST ? url.searchParams.get("id") : null;
};

/** Whether the link opens the site's own app; links to other apps are never touched. */
export function isOwnListing(href: string, own: OwnListing): boolean {
  const app = appOf(href);
  return app !== null && (app === appOf(own.appStore) || app === appOf(own.googlePlay));
}

/** The campaign of the SEO page itself, or null on any other page. */
export function campaignFromPage(slug: string | null): StoreCampaign | null {
  const campaign = cleanValue(slug);
  return campaign ? { source: SEO_SOURCE, medium: "organic", campaign } : null;
}

/** The link that counts the click first, for the store of the visitor's phone; null for others. */
export function countedStoreLink(href: string, campaign: StoreCampaign, platform: Platform, origin: string): string | null {
  if (campaign.source !== SEO_SOURCE || !URL.canParse(href)) return null;
  const host = new URL(href).hostname.toLowerCase();
  const own = (platform === "ios" && host === APP_STORE_HOST) || (platform === "android" && host === GOOGLE_PLAY_HOST);
  return own ? new URL(goPath(campaign.campaign), origin).toString() : null;
}

type AttributionWindow = {
  location: { search: string; origin: string };
  sessionStorage: Pick<Storage, "getItem" | "setItem">;
};

type AttributionDocument = {
  documentElement: { getAttribute: (name: string) => string | null };
  querySelectorAll: (selector: string) => ArrayLike<{ href: string }>;
};

const readStored = (win: Pick<AttributionWindow, "sessionStorage">): string | null => {
  try {
    return win.sessionStorage.getItem(CAMPAIGN_STORAGE_KEY);
  } catch {
    return null;
  }
};

/**
 * The campaign of the visit as `utm_*` values, for a code the visitor takes into the app (a deck, a
 * plan): the app cannot ask an iPhone where its user came from, the code can tell. A visit that
 * started on a page without a campaign says so, or the backend would credit the page of the code.
 */
export function visitUtm(win: Pick<AttributionWindow, "sessionStorage">): Record<string, string> | undefined {
  const stored = readStored(win);
  if (stored === UNMARKED_VISIT) return { utm_source: SITE_SOURCE, utm_campaign: UNMARKED_VISIT };
  const campaign = campaignFromStorage(stored);
  if (!campaign) return undefined;
  return {
    utm_source: campaign.source,
    ...(campaign.medium ? { utm_medium: campaign.medium } : {}),
    utm_campaign: campaign.campaign,
  };
}

const remember = (win: AttributionWindow, campaign: StoreCampaign | null): void => {
  try {
    win.sessionStorage.setItem(CAMPAIGN_STORAGE_KEY, campaign ? JSON.stringify(campaign) : UNMARKED_VISIT);
  } catch {
    // Storage can be off (private mode); the links on this page are still rewritten.
  }
};

/**
 * Finds the campaign of the visit (the URL's, else the one the visit started with, else this SEO
 * page's), remembers it and rewrites every link on the page to the
 * site's own app. Returns the campaign applied.
 */
export function applyStoreAttribution(
  win: AttributionWindow,
  doc: AttributionDocument,
  own: OwnListing,
  platform: Platform = detectPlatform(),
): StoreCampaign | null {
  const stored = readStored(win);
  const started =
    stored === UNMARKED_VISIT
      ? null
      : (campaignFromStorage(stored) ?? campaignFromPage(doc.documentElement.getAttribute(SEO_CAMPAIGN_ATTRIBUTE)));
  const campaign = campaignFromSearch(win.location.search) ?? started;
  remember(win, campaign);
  if (!campaign) return null;
  Array.from(doc.querySelectorAll(STORE_LINK_SELECTOR))
    .filter((anchor) => isOwnListing(anchor.href, own))
    .forEach((anchor) => {
      anchor.href =
        countedStoreLink(anchor.href, campaign, platform, win.location.origin) ?? withStoreCampaign(anchor.href, campaign);
    });
  Array.from(doc.querySelectorAll(WEB_APP_LINK_SELECTOR)).forEach((anchor) => {
    anchor.href = withWebAppCampaign(anchor.href, campaign);
  });
  return campaign;
}
