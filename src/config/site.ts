// Operational config for every landing. Values come from `.env` (SITE_URL,
// SITE_NAME, APPLICATION_ID, LEADS_API_URL, analytics ids, etc.).
//
// Visual brand tokens (theme color, favicons, OG image, font URL) live in the
// landing's own `@site/config/brand.ts` — they are not env-driven because each
// landing configures them once and rarely changes them.
export type LocaleKey = "en" | "uk" | "es" | "de" | "fr" | "pl";

const requiredEnv = (key: string) => {
  const value = import.meta.env?.[key] ?? process.env[key];

  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }

  return value;
};

const optionalEnv = (key: string, fallback = "") =>
  import.meta.env?.[key] ?? process.env[key] ?? fallback;

const normalizeAssetPath = (path: string) => path.replace(/^\/+/, "");

const stripTrailingSlash = (url: string) => url.replace(/\/+$/, "");

export const siteConfig = {
  name: requiredEnv("SITE_NAME"),
  clarityProjectId: requiredEnv("CLARITY_PROJECT_ID"),
  heroImagePath: normalizeAssetPath(requiredEnv("HERO_IMAGE_PATH")),
  scriptPath: normalizeAssetPath(requiredEnv("SITE_SCRIPT_PATH")),

  termlyUuid: optionalEnv("TERMLY_WEBSITE_UUID"),
  gaMeasurementId: optionalEnv("GA_MEASUREMENT_ID"),
  turnstileSiteKey: optionalEnv("TURNSTILE_SITE_KEY"),

  leadsApiUrl: stripTrailingSlash(requiredEnv("LEADS_API_URL")),
  applicationId: requiredEnv("APPLICATION_ID"),
};

const rawSiteUrl = requiredEnv("SITE_URL");

export const siteUrl = rawSiteUrl.endsWith("/") ? rawSiteUrl : `${rawSiteUrl}/`;

export const absoluteUrl = (path: string) => new URL(path, siteUrl).href;

export const pageAssetUrl = (pagePath: string, assetPath: string) => {
  const depth = pagePath.split("/").filter(Boolean).length;
  const prefix = depth === 0 ? "./" : "../".repeat(depth);

  return `${prefix}${normalizeAssetPath(assetPath)}`;
};

export const supportedLocales = [
  {
    key: "en",
    hreflang: "en",
    path: "/",
  },
  {
    key: "uk",
    hreflang: "uk",
    path: "/uk/",
  },
  {
    key: "es",
    hreflang: "es",
    path: "/es/",
  },
  {
    key: "de",
    hreflang: "de",
    path: "/de/",
  },
  {
    key: "fr",
    hreflang: "fr",
    path: "/fr/",
  },
  {
    key: "pl",
    hreflang: "pl",
    path: "/pl/",
  },
] as const;

export const xDefaultPath = "/";

// Contract every landing implements at `@site/config/brand.ts`.
export type BrandTokens = {
  themeColor: string;
  themeColorDark?: string;
  /** Pin the landing to one palette: ThemeInit always applies it and ThemeToggle renders nothing. */
  forcedTheme?: "light" | "dark";
  trackingGlobal: string;
  faviconPath: string;
  faviconDarkPath: string;
  ogImagePath: string;
  googleFontsUrl: string;
  logoPath: string;
  /** Footer logo; defaults to "assets/LOGOFLUXOBlack.png". */
  footerLogoPath?: string;
  twitterSite?: string;
  twitterCreator?: string;
  /** Numeric App Store id ("6825772359"); renders the iOS Safari Smart App Banner on every page. */
  appStoreId?: string;
  /** Directory badges (Fazier, ...) shown at the bottom of the footer, on the home page ("/") only. */
  footerBadges?: readonly FooterBadge[];
};

export type FooterBadge = {
  href: string;
  /** Shown on the dark theme, and on both when `imageUrlLight` is absent. */
  imageUrl: string;
  /** Shown instead of `imageUrl` while the page is on the light theme (`html[data-theme="light"]`). */
  imageUrlLight?: string;
  alt: string;
  width: number;
};
