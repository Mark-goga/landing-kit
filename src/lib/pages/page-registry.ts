/**
 * The registry of a landing's own SEO pages (tools, calculators, templates, decks): every page
 * once, with the group that ties its language versions together. The page shell takes its
 * hreflang and language switcher from the group, and the sitemap lists every page with the
 * alternates of its group, so a translation is one new entry and nothing else.
 */
export type PageChangeFrequency = "daily" | "weekly" | "monthly" | "yearly";

export type PageEntry<Locale extends string = string> = {
  readonly path: string;
  readonly group: string;
  readonly locale: Locale;
  readonly priority: string;
  readonly cover?: string;
  readonly coverAlt?: string;
  readonly changefreq?: PageChangeFrequency;
};

export type PageAlternate = { readonly hreflang: string; readonly href: string };

type UrlOf = (path: string) => string;

export const pageByPath = <L extends string>(pages: readonly PageEntry<L>[], path: string): PageEntry<L> | undefined =>
  pages.find((page) => page.path === path);

export const pageGroup = <L extends string>(pages: readonly PageEntry<L>[], entry: PageEntry<L>): PageEntry<L>[] =>
  pages.filter((page) => page.group === entry.group);

/** The page the group points `x-default` at: its version in the default language, else its first. */
const defaultOf = <L extends string>(group: readonly PageEntry<L>[], defaultLocale: string): PageEntry<L> | undefined =>
  group.find((page) => page.locale === defaultLocale) ?? group.at(0);

export function pageAlternates<L extends string>(
  pages: readonly PageEntry<L>[],
  entry: PageEntry<L>,
  urlOf: UrlOf,
  defaultLocale = "en",
): PageAlternate[] {
  const group = pageGroup(pages, entry);
  const fallback = defaultOf(group, defaultLocale);
  return [
    ...group.map((page) => ({ hreflang: page.locale, href: urlOf(page.path) })),
    ...(fallback ? [{ hreflang: "x-default", href: urlOf(fallback.path) }] : []),
  ];
}

/** The path of every language version of `entry`, for the language switcher. */
export function pageTranslations<L extends string>(
  pages: readonly PageEntry<L>[],
  entry: PageEntry<L>,
): Partial<Record<L, string>> {
  return Object.fromEntries(pageGroup(pages, entry).map((page) => [page.locale, page.path])) as Partial<Record<L, string>>;
}

/** Sitemap `<url>` entries for every page, each with the hreflang alternates of its group. */
export function pageSitemapUrls<L extends string>(
  pages: readonly PageEntry<L>[],
  urlOf: UrlOf,
  defaultLocale = "en",
): string {
  return pages
    .map((page) => {
      const alternates = pageAlternates(pages, page, urlOf, defaultLocale)
        .map((alternate) => `    <xhtml:link rel="alternate" hreflang="${alternate.hreflang}" href="${alternate.href}"/>`)
        .join("\n");
      return `  <url>
    <loc>${urlOf(page.path)}</loc>
    <changefreq>${page.changefreq ?? "weekly"}</changefreq>
    <priority>${page.priority}</priority>
${alternates}
  </url>`;
    })
    .join("\n");
}

/**
 * The mistakes a registry must never ship: a path twice, or two versions of one group in the
 * same language (hreflang would name two pages for one language). Empty when the registry is sound.
 */
export function pageRegistryProblems(pages: readonly PageEntry[]): string[] {
  const seen = new Set<string>();
  const languages = new Set<string>();
  return pages.flatMap((page) => {
    const problems: string[] = [];
    if (seen.has(page.path)) problems.push(`${page.path} is listed twice`);
    const language = `${page.group}:${page.locale}`;
    if (languages.has(language)) problems.push(`${page.group} has two ${page.locale} pages`);
    seen.add(page.path);
    languages.add(language);
    return problems;
  });
}
