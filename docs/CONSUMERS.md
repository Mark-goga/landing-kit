# Consuming landing-kit

## Add the submodule

```bash
git submodule add https://github.com/Mark-goga/landing-kit.git landing-kit
git submodule update --init --recursive
```

## Aliases

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "paths": {
      "@kit/*":  ["./landing-kit/src/*"],
      "@site/*": ["./src/*"]
    }
  }
}
```

`astro.config.mjs`:

```js
import path from "node:path";

export default defineConfig({
  vite: {
    resolve: {
      alias: {
        "@site": path.resolve(process.cwd(), "src"),
        "@kit":  path.resolve(process.cwd(), "landing-kit/src"),
      }
    }
  }
});
```

## Files the kit expects at `@site/…`

- `src/config/site.ts` — thin re-export of `@kit/config/site`
- `src/data/locales.ts` — must satisfy `LandingContent` shape
- `src/config/stores.ts` — `storeLinks`: the site's own app in both stores. Only links to this app get a campaign
- `src/data/seo-links.ts` — for a site with SEO pages (`components/pages/*`): `seoLinks` (one `/go` link per group of
  pages) and `seoCampaign(path)`. `npm run links:publish` (`scripts/seo-links-publish.ts`) sends them to the backend
- `src/content.config.ts` — re-export kit content collections schema
- `src/pages/*.astro` — thin stubs importing kit pages (cookies, privacy, blog/[slug], etc.)

## Required env

`SITE_NAME`, `SITE_URL`, `APPLICATION_ID`, `LEADS_API_URL`, `CLARITY_PROJECT_ID`, `HERO_IMAGE_PATH`, `SITE_SCRIPT_PATH`, `ASTRO_BASE_PATH`.

## Optional env

| Var | Effect |
|---|---|
| `TERMLY_WEBSITE_UUID` | Termly consent banner |
| `GA_MEASUREMENT_ID` | GA4 loader |
| `TURNSTILE_SITE_KEY` | Cloudflare Turnstile on lead form |

> Search engine ownership verification (Google/Bing/Yandex Search Console) is done via **DNS TXT record**, not HTML meta tag — no env var needed.

See `src/config/site.ts` in the kit for defaults and full list.

## Brand tokens

| Token | Env var | Default |
|---|---|---|
| `name` | `SITE_NAME` | required |
| `themeColor` | `SITE_THEME_COLOR` | `#4C27E3` |
| `trackingGlobal` | `SITE_TRACKING_GLOBAL` | `siteTrack` |
| `faviconPath` | `SITE_FAVICON_PATH` | `assets/favicon.png` |
| `faviconDarkPath` | `SITE_FAVICON_DARK_PATH` | `assets/favicon-dark.png` |
| `ogImagePath` | `SITE_OG_IMAGE_PATH` | `/assets/Photo_herosection_NEW.png` |
| `googleFontsUrl` | `SITE_GOOGLE_FONTS_URL` | Roboto Flex |

Additional visual tweaks: layer CSS variables in consumer stylesheet, do not fork kit CSS.

## Optional: web app and Smart App Banner

A landing whose product also runs in the browser opts in with three settings. Leave
them out and nothing changes.

| Setting | Where | Effect |
|---|---|---|
| `storeLinks.webApp` | `src/config/stores.ts` | Desktop "Get started" opens this URL (the web app's sign-up) instead of the store popup. Mobile still goes to the store. |
| `header.signIn` (`{ label, href, clarityEvent }`) | `src/data/locales.ts`, per locale | "Log in" link next to the header CTA (style `.header-login` in the consumer stylesheet) and in the mobile menu. Add `signIn?: Action` to the consumer's `header` type. |
| `appStoreId` | `src/config/brand.ts` | `<meta name="apple-itunes-app">` on every page: iOS Safari shows its install banner. |

Both web app links get the visit's `/go` campaign as `utm_*` parameters (`lib/store-attribution.ts`).

## Optional: Download page

`components/DownloadPage.astro` renders `/download/` (and `/<locale>/download/`): a card per
platform, a short FAQ, and `MobileApplication` / `WebApplication` / `FAQPage` structured
data. Keep it short: features belong on the home page, and repeating them here makes the
two pages compete for the same searches. To opt in:

1. `src/data/download.ts` exports `downloadApp: DownloadApp` (name, schema.org category,
   `links` per platform, optional `iosMinVersion`) and `downloadContent: Record<LocaleKey, DownloadContent>`
   (types in `lib/download.ts`). A platform with no link is not shown, so a mobile-only
   app leaves out `web`.
2. One stub per locale: `src/pages/download.astro`, `src/pages/<locale>/download.astro`:
   `<DownloadPage locale="uk" storeLinks={storeLinks} />`.
3. Add `downloadSitemapUrls()` from `lib/download.ts` to the site's sitemap and link the
   page from the footer.

Keep the facts in the copy (OS version, devices, languages, price) in step with the store
listings. The accent can be retinted with `--download-accent` / `--download-accent-dark`.

## Updating to a newer kit revision

```bash
cd landing-kit
git fetch origin
git checkout <sha-or-main>
cd ..
git add landing-kit
git commit -m "chore: bump landing-kit to <sha>"
```

**Before committing the bump**: run consumer `npm run build` locally and eyeball the site. The submodule pointer is a hard dependency — a broken pointer breaks Vercel deploy.

## Pulling latest for a fresh clone / new machine

```bash
git clone <landing-repo>
cd <landing-repo>
git submodule update --init --recursive
```

Or clone with `--recurse-submodules` from the start.

## Workflows a landing calls

| Workflow | When | What |
|---|---|---|
| `catalog.yml` | push to main, pull request | publishes the official decks or blueprints and the `/go` links of the SEO pages |
| `index-now.yml` | Vercel's `vercel.deployment.success` | sends the pages a deploy changed to Bing and the other IndexNow engines |

`npm run indexnow -- --dry-run` prints what would be sent. The key is `public/<32 hex characters>.txt`.
