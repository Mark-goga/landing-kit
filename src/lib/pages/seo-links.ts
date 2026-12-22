/**
 * The /go links of a landing's SEO pages. Every group of pages (a deck in one language, an exam
 * subject, a calculator) has one link, `/go/<slug>/`: on phones the store buttons of its pages
 * lead there, so the backend counts the click and the store keeps the installs under the slug.
 * The landing declares its groups in `@site/data/seo-links.ts`; `npm run links:publish` sends them
 * to the backend after a push to main.
 */
export type SeoLink = {
  /** `s-fx-<group>` for Fluxo, `s-dz-<group>` for Dzing. Never changes once published. */
  readonly slug: string;
  /** The main page of the group. */
  readonly landingPath: string;
  /** What the group is, as the dashboard shows it. */
  readonly note: string;
};

/** The backend's limit (`TRACKING_LINK_SLUG_MAX`). */
export const SEO_LINK_SLUG_MAX = 30;

const SLUG = /^s-(?:fx|dz)-[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const goPath = (slug: string): string => `/go/${slug}/`;

/** The mistakes a list of links must never ship; empty when it is sound. */
export function seoLinkProblems(links: readonly SeoLink[]): string[] {
  const slugs = links.map((link) => link.slug);
  return links.flatMap((link, index) => [
    ...(SLUG.test(link.slug) ? [] : [`${link.slug}: not s-fx-<group> or s-dz-<group>`]),
    ...(link.slug.length > SEO_LINK_SLUG_MAX
      ? [`${link.slug}: ${link.slug.length} characters, the limit is ${SEO_LINK_SLUG_MAX}`]
      : []),
    ...(slugs.indexOf(link.slug) === index ? [] : [`${link.slug}: used twice`]),
    ...(link.landingPath.startsWith("/") && link.landingPath.endsWith("/") ? [] : [`${link.slug}: ${link.landingPath} is not a page path`]),
  ]);
}
