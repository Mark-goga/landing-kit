import { absoluteUrl, supportedLocales, type LocaleKey } from "../config/site";

/**
 * The shared Download page (components/DownloadPage.astro). A landing opts in with
 * `@site/data/download.ts` exporting `downloadApp` and `downloadContent`, plus a thin
 * stub per locale under `src/pages/` (see docs/CONSUMERS.md).
 */
export type DownloadPlatform = "ios" | "android" | "web";

export const DOWNLOAD_PLATFORMS: readonly DownloadPlatform[] = ["ios", "android", "web"];

/** Facts about the app itself, the same in every language. */
export type DownloadApp = {
  /** Brand name used in structured data ("Fluxo"). */
  name: string;
  /** schema.org application category ("EducationalApplication", "FinanceApplication"). */
  applicationCategory: string;
  /** Where each platform's button goes; a platform without a link is not shown. */
  links: Partial<Record<DownloadPlatform, string>>;
  /** Minimum iOS version from the App Store listing ("16.4"), if known. */
  iosMinVersion?: string;
};

export type DownloadPlatformContent = {
  /** Card title ("iPhone & iPad"). */
  name: string;
  /** One line under the card title: requirements or price ("For iPhone and iPad with iOS 16.4 or later."). */
  desc: string;
  /** Button label ("Download on the App Store"). */
  cta: string;
};

export type DownloadContent = {
  metaTitle: string;
  metaDescription: string;
  breadcrumb: string;
  /** H1; may hold one `<span class="hero-keyword">` highlight. */
  titleHtml: string;
  lead: string;
  /** Badge on the card that matches the visitor's device. */
  yourDevice: string;
  platforms: Partial<Record<DownloadPlatform, DownloadPlatformContent>>;
  faqTitle: string;
  faq: { question: string; answer: string }[];
};

export const downloadPath = (locale: LocaleKey) => (locale === "en" ? "/download/" : `/${locale}/download/`);

/** Sitemap `<url>` entries for every locale's Download page, with hreflang alternates. */
export const downloadSitemapUrls = (): string => {
  const alternates = [
    ...supportedLocales.map(
      (locale) => `    <xhtml:link rel="alternate" hreflang="${locale.hreflang}" href="${absoluteUrl(downloadPath(locale.key))}"/>`,
    ),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${absoluteUrl(downloadPath("en"))}"/>`,
  ].join("\n");

  return supportedLocales
    .map(
      (locale) => `  <url>
    <loc>${absoluteUrl(downloadPath(locale.key))}</loc>
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>
${alternates}
  </url>`,
    )
    .join("\n");
};
