/**
 * Sign-in into the landing's web app without leaving the page, the way a product site with
 * its own app does it: a dialog here (WebAppAuthDialog) signs the visitor in against the
 * MindAI API directly, then hands the session over to the web app, which keeps it.
 *
 * - Email and password: the dialog signs in (or up), trades the session for a one-time ticket
 *   (`POST /auth/handoff`, which also rotates the tokens it saw) and opens
 *   `<app>/auth/handoff?ticket=…&next=…`; the web app exchanges the ticket and opens `next`.
 *   The page never stores a token.
 * - Apple and Google: a full-page redirect to the provider, started with `next`; the API
 *   returns the visitor straight to the same handoff screen of the web app.
 *
 * Whether this browser already has a web app session is the web app's to say: it keeps the
 * cookie `sessionCookie` (no credential, only the hint) set on the site's domain while it has
 * one. A visitor with it skips the dialog and goes straight to `next`.
 *
 * Any part of a page asks for the dialog with `requestWebAppEntry`; a page without one answers
 * false and the caller follows its plain link instead.
 */
import { tunnelHeaders } from "./tunnel-headers";
import { z } from "zod";
import {
  authControllerAppleStartResponse,
  authControllerGoogleStartResponse,
  authControllerHandOffResponse,
  authControllerLoginBodyPasswordMax,
  authControllerLoginBodyPasswordMin,
  authControllerLoginResponse,
} from "../api/generated/web-app-auth.zod";

export const WEB_APP_ENTRY_EVENT = "landing:web-app-entry";

/** The web app's screen that takes a handed-over session; the MindAI API returns there too. */
export const WEB_APP_HANDOFF_PATH = "/auth/handoff";

const PROBE_ORIGIN = "https://app.invalid";

// A path inside the web app, never a way out of it: "//evil", "/\evil" and "/\t/evil" (the
// URL parser drops the tab) all resolve to another origin. The API checks it the same way.
export const appPathSchema = z
  .string()
  .max(512)
  .regex(/^\/(?![/\\])/)
  .refine((path) => URL.canParse(path, PROBE_ORIGIN) && new URL(path, PROBE_ORIGIN).origin === PROBE_ORIGIN);

export const accountModeSchema = z.enum(["signIn", "signUp"]);

export type AccountMode = z.infer<typeof accountModeSchema>;

const webAppEntrySchema = z.object({
  mode: accountModeSchema,
  next: appPathSchema,
  from: z.string(),
  /** `save`: the visitor signs in to keep something made here (the dialog says so). */
  intent: z.enum(["enter", "save"]).optional(),
});

export type WebAppEntry = z.infer<typeof webAppEntrySchema>;

/** What the dialog needs to reach the API and the web app; WebAppAuthDialog's `config`. */
export const webAppAuthConfigSchema = z.object({
  appUrl: z.url(),
  apiUrl: z.url(),
  applicationId: z.string().min(1),
  sessionCookie: z.string().regex(/^[A-Za-z0-9_-]+$/),
});

export type WebAppAuthConfig = z.infer<typeof webAppAuthConfigSchema>;

/** Asks the page's sign-in dialog to take the visitor in; true when one did. */
export const requestWebAppEntry = (entry: WebAppEntry, target: EventTarget = document): boolean =>
  !target.dispatchEvent(new CustomEvent(WEB_APP_ENTRY_EVENT, { detail: entry, cancelable: true }));

/** The entry an event carries, or null for an event this module did not send. */
export const entryOf = (event: Event): WebAppEntry | null => {
  if (!(event instanceof CustomEvent)) return null;
  const parsed = webAppEntrySchema.safeParse(event.detail);
  return parsed.success ? parsed.data : null;
};

/** The web app path a link points at, with its query (the campaign rides along). */
export const appPathOf = (href: string, path = "/"): string => {
  const url = URL.canParse(href) ? new URL(href) : null;
  return `${path}${url?.search ?? ""}`;
};

/** The web app at `next`, for a visitor who already has a session there. */
export const webAppUrl = (appUrl: string, next: string): string => new URL(next, appUrl).href;

/** The web app's handoff screen for a ticket, which opens `next` once it holds the session. */
export const handoffUrl = (appUrl: string, ticket: string, next: string): string => {
  const url = new URL(WEB_APP_HANDOFF_PATH, appUrl);
  url.searchParams.set("ticket", ticket);
  url.searchParams.set("next", next);
  return url.href;
};

/** Whether the web app said this browser has its session (see the module comment). */
export const hasAppSession = (cookieName: string, cookies: string): boolean =>
  cookies.split(";").some((part) => part.trim() === `${cookieName}=1`);

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(authControllerLoginBodyPasswordMin).max(authControllerLoginBodyPasswordMax),
});

export type Credentials = z.infer<typeof credentialsSchema>;

export type CredentialsProblem = "emailInvalid" | "passwordShort";

/** The first thing wrong with each field, or an empty object when the form can go. */
export const credentialsProblems = (input: { email: string; password: string }): Partial<Record<keyof Credentials, CredentialsProblem>> => {
  const parsed = credentialsSchema.safeParse(input);
  if (parsed.success) return {};
  const fields = new Set(parsed.error.issues.map((issue) => issue.path[0]));
  return {
    ...(fields.has("email") ? { email: "emailInvalid" as const } : {}),
    ...(fields.has("password") ? { password: "passwordShort" as const } : {}),
  };
};

const NAME_MIN = 2;
const NAME_MAX = 120;

/** A new account needs a name; the dialog asks for none, so it is the email's local part. */
export const accountNameOf = (email: string): string => {
  const local = email.split("@")[0]?.trim() ?? "";
  return (local.length >= NAME_MIN ? local : email).slice(0, NAME_MAX);
};

export type AuthFailure = "invalidCredentials" | "emailTaken" | "otherSignIn" | "rateLimited" | "unavailable" | "network" | "generic";

const FAILURES: Record<string, AuthFailure> = {
  "auth.invalid_credentials": "invalidCredentials",
  "user.email_already_exists": "emailTaken",
  "auth.account_uses_other_sign_in": "otherSignIn",
  "auth.oauth_platform_not_supported": "unavailable",
  "auth.google_not_configured": "unavailable",
  "auth.apple_not_configured": "unavailable",
  "http.too_many_requests": "rateLimited",
};

const errorBodySchema = z.object({ code: z.string() });

export class WebAppAuthError extends Error {
  constructor(readonly failure: AuthFailure) {
    super(`web app sign-in failed: ${failure}`);
    this.name = "WebAppAuthError";
  }
}

const failureOf = async (response: Response): Promise<AuthFailure> => {
  const body = errorBodySchema.safeParse(await response.json().catch(() => null));
  const known = body.success ? FAILURES[body.data.code] : undefined;
  return known ?? (response.status === 429 ? "rateLimited" : "generic");
};

const call = async <T>(url: string, init: RequestInit, schema: z.ZodType<T>): Promise<T> => {
  const headers: Record<string, string> = { Accept: "application/json", ...tunnelHeaders(url) };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(url, { ...init, credentials: "omit", headers }).catch(() => null);
  if (!response) throw new WebAppAuthError("network");
  if (!response.ok) throw new WebAppAuthError(await failureOf(response));
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new WebAppAuthError("generic");
  return parsed.data;
};

const apiUrl = (config: WebAppAuthConfig, path: string): string => `${config.apiUrl.replace(/\/+$/, "")}${path}`;

const sessionSchema = z.object({ tokens: authControllerLoginResponse.shape.tokens });

/**
 * Signs in (or up) with a password and hands the session over to the web app: the URL to
 * open. The tokens of the sign-in are rotated by the handoff, so the ones seen here die.
 */
export const passwordHandoff = async (
  config: WebAppAuthConfig,
  mode: AccountMode,
  credentials: Credentials,
  next: string,
): Promise<string> => {
  const body = {
    applicationId: config.applicationId,
    platform: "web",
    email: credentials.email,
    password: credentials.password,
    ...(mode === "signUp" ? { name: accountNameOf(credentials.email) } : {}),
  };
  const path = mode === "signUp" ? "/auth/register" : "/auth/login";
  const { tokens } = await call(apiUrl(config, path), { method: "POST", body: JSON.stringify(body) }, sessionSchema);
  const { ticket } = await call(
    apiUrl(config, "/auth/handoff"),
    { method: "POST", body: JSON.stringify({ refreshToken: tokens.refreshToken }) },
    authControllerHandOffResponse,
  );
  return handoffUrl(config.appUrl, ticket, next);
};

export type SocialProvider = "apple" | "google";

const startSchema = z.union([authControllerGoogleStartResponse, authControllerAppleStartResponse]);

/** The provider's consent page for a sign-in that ends on the web app's handoff screen. */
export const socialSignInUrl = async (config: WebAppAuthConfig, provider: SocialProvider, next: string): Promise<string> => {
  const query = new URLSearchParams({ applicationId: config.applicationId, platform: "web", next });
  const { url } = await call(apiUrl(config, `/auth/${provider}/start?${query.toString()}`), { method: "GET" }, startSchema);
  return url;
};

const modeCopySchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  submit: z.string(),
  apple: z.string(),
  google: z.string(),
  /** The question before the switch to the other mode, and the switch itself. */
  switchPrompt: z.string(),
  switchAction: z.string(),
});

/** The dialog's words in one language; a landing that offers the dialog has them in its content. */
export const webAppAuthCopySchema = z.object({
  signIn: modeCopySchema,
  signUp: modeCopySchema,
  /** Subtitle while the dialog saves a generated result into the account. */
  saveSubtitle: z.string(),
  or: z.string(),
  email: z.string(),
  password: z.string(),
  showPassword: z.string(),
  hidePassword: z.string(),
  close: z.string(),
  /** `{terms}` and `{privacy}` mark where the two links go. */
  legal: z.string(),
  terms: z.string(),
  privacy: z.string(),
  problems: z.object({ emailInvalid: z.string(), passwordShort: z.string() }),
  failures: z.object({
    invalidCredentials: z.string(),
    emailTaken: z.string(),
    otherSignIn: z.string(),
    rateLimited: z.string(),
    unavailable: z.string(),
    network: z.string(),
    generic: z.string(),
  }),
});

export type WebAppAuthCopy = z.infer<typeof webAppAuthCopySchema>;

/** The legal line split around its two links. */
export const legalParts = (legal: string): { before: string; middle: string; after: string } => {
  const [before = "", rest = ""] = legal.split("{terms}");
  const [middle = "", after = ""] = rest.split("{privacy}");
  return { before, middle, after };
};
