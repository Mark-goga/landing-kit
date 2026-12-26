import { brandTokens } from "@site/config/brand";
import { isSiteLocale } from "../config/site";

/** The picture a link to a page without its own cover shows in chats: the landing's, in the page's language. */
export const ogImage = (lang: string) => {
  const path = brandTokens.ogImagePath(isSiteLocale(lang) ? lang : "en");
  return { path, width: 1200, height: 630, type: path.endsWith(".png") ? "image/png" : "image/jpeg" } as const;
};
