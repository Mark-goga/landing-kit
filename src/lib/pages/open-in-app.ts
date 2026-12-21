/**
 * "Open in the app" for a page whose result the app can take over (a Dzing blueprint, later a
 * Fluxo set): the page asks the backend for a short-code link, and only the code travels. A phone
 * follows the universal link (the app opens, or the site's /open/<code> page sends it to the
 * store); a computer shows a QR code of the same link and the code itself. The code is kept per
 * page and params, so coming back from the store opens the app without a second link.
 */
export type OpenDevice = "ios" | "android" | "desktop";

export type OpenLink = { readonly code: string; readonly url: string; readonly expiresAt: string };

export type RememberedLink = OpenLink & { readonly paramsKey: string };

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

const CODE = /^[2-9A-HJKMNP-Z]{6}$/;

export function openDeviceOf(userAgent: string, touchPoints = 0): OpenDevice {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  if (/macintosh/i.test(userAgent) && touchPoints > 1) return "ios";
  return "desktop";
}

export const paramsKeyOf = (params: unknown): string => JSON.stringify(params);

export function rememberedLink(storage: Storage, key: string, paramsKey: string, now: Date): OpenLink | null {
  const raw = storage.getItem(key);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<RememberedLink>;
    if (
      typeof value.code !== "string" ||
      !CODE.test(value.code) ||
      typeof value.url !== "string" ||
      typeof value.expiresAt !== "string" ||
      value.paramsKey !== paramsKey ||
      Date.parse(value.expiresAt) <= now.getTime()
    )
      return null;
    return { code: value.code, url: value.url, expiresAt: value.expiresAt };
  } catch {
    return null;
  }
}

export function rememberLink(storage: Storage, key: string, link: OpenLink, paramsKey: string): void {
  storage.setItem(key, JSON.stringify({ ...link, paramsKey }));
}

/**
 * The Google Play link that hands the code to the app after install: Play passes `referrer`
 * through the Install Referrer API, where the app reads `<referrerKey>=<code>` and the campaign.
 */
export function playStoreLink(
  storeUrl: string,
  referrerKey: string,
  code: string,
  campaign: Readonly<Record<string, string>> = {},
): string {
  const url = new URL(storeUrl);
  const referrer = new URLSearchParams({ [referrerKey]: code, ...campaign });
  url.searchParams.set("referrer", referrer.toString());
  return url.toString();
}

/** The code at the end of an /open/<code> path, upper-cased, or null when it is not one. */
export function openCodeOfPath(pathname: string): string | null {
  const code = pathname.replace(/\/+$/, "").split("/").at(-1)?.toUpperCase() ?? "";
  return CODE.test(code) ? code : null;
}

export async function createOpenLink(endpoint: string, body: Record<string, unknown>): Promise<OpenLink> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`open link: ${response.status}`);
  const answer = (await response.json()) as Partial<OpenLink>;
  if (typeof answer.code !== "string" || typeof answer.url !== "string" || typeof answer.expiresAt !== "string")
    throw new Error("open link: unexpected answer");
  return { code: answer.code, url: answer.url, expiresAt: answer.expiresAt };
}
