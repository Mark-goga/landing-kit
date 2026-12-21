import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  accountNameOf,
  appPathOf,
  credentialsProblems,
  entryOf,
  handoffUrl,
  hasAppSession,
  legalParts,
  passwordHandoff,
  requestWebAppEntry,
  socialSignInUrl,
  WEB_APP_ENTRY_EVENT,
  WebAppAuthError,
  webAppUrl,
  type WebAppAuthConfig,
  type WebAppEntry,
} from "./web-app-auth";

const APP = "https://app.fluxo.today";
const API = "https://api.fluxo.today";
const entry: WebAppEntry = { mode: "signUp", next: "/claim/d1?utm_source=fluxo.today", from: "tool-save", intent: "save" };
const config: WebAppAuthConfig = { appUrl: APP, apiUrl: `${API}/`, applicationId: "app-1", sessionCookie: "fluxo_signed_in" };

const realFetch = globalThis.fetch;

type Call = { url: string; init: RequestInit };

const answering = (...responses: Response[]): Call[] => {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new TypeError("network down");
    return next;
  }) as typeof fetch;
  return calls;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const SESSION = {
  user: {},
  session: {},
  tokens: { accessToken: "site-access", refreshToken: "site-refresh" },
  entitlements: {},
  onboardingCompleted: false,
};

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("requestWebAppEntry", () => {
  it("is handled only when a dialog takes the entry", () => {
    const page = new EventTarget();
    assert.equal(requestWebAppEntry(entry, page), false);

    let seen: WebAppEntry | null = null;
    page.addEventListener(WEB_APP_ENTRY_EVENT, (event) => {
      seen = entryOf(event);
      event.preventDefault();
    });
    assert.equal(requestWebAppEntry(entry, page), true);
    assert.deepEqual(seen, entry);
  });

  it("ignores an event whose entry does not fit", () => {
    for (const next of ["//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example"]) {
      const odd = new CustomEvent(WEB_APP_ENTRY_EVENT, { detail: { ...entry, next } });
      assert.equal(entryOf(odd), null, next);
    }
    assert.equal(entryOf(new Event(WEB_APP_ENTRY_EVENT)), null);
  });
});

describe("web app addresses", () => {
  it("keeps the campaign of the link it replaces", () => {
    assert.equal(appPathOf(`${APP}/onboarding/sign-in?utm_source=x&utm_campaign=c1`), "/?utm_source=x&utm_campaign=c1");
    assert.equal(appPathOf(`${APP}/`), "/");
    assert.equal(appPathOf("not a url"), "/");
  });

  it("sends a handed-over session to the handoff screen with where to go", () => {
    const url = new URL(handoffUrl(APP, "t1", entry.next));
    assert.equal(url.origin + url.pathname, `${APP}/auth/handoff`);
    assert.equal(url.searchParams.get("ticket"), "t1");
    assert.equal(url.searchParams.get("next"), entry.next);
    assert.equal(webAppUrl(APP, entry.next), `${APP}/claim/d1?utm_source=fluxo.today`);
  });
});

describe("hasAppSession", () => {
  it("reads only the web app's own hint, set", () => {
    assert.equal(hasAppSession("fluxo_signed_in", "theme=dark; fluxo_signed_in=1"), true);
    assert.equal(hasAppSession("fluxo_signed_in", "fluxo_signed_in="), false);
    assert.equal(hasAppSession("fluxo_signed_in", "xfluxo_signed_in=1"), false);
    assert.equal(hasAppSession("fluxo_signed_in", ""), false);
  });
});

describe("credentials", () => {
  it("names what is wrong with each field", () => {
    assert.deepEqual(credentialsProblems({ email: " Me@Example.com ", password: "12345678" }), {});
    assert.deepEqual(credentialsProblems({ email: "me@", password: "1234567" }), {
      email: "emailInvalid",
      password: "passwordShort",
    });
  });

  it("names a new account after its email", () => {
    assert.equal(accountNameOf("olena.k@example.com"), "olena.k");
    assert.equal(accountNameOf("a@example.com"), "a@example.com");
  });

  it("splits the legal line around its links", () => {
    assert.deepEqual(legalParts("By continuing, you agree to our {terms} and accept our {privacy}."), {
      before: "By continuing, you agree to our ",
      middle: " and accept our ",
      after: ".",
    });
  });
});

describe("passwordHandoff", () => {
  it("signs up, trades the session for a ticket and points at the handoff screen", async () => {
    const calls = answering(json(201, SESSION), json(200, { ticket: "t1" }));

    const url = await passwordHandoff(config, "signUp", { email: "olena@example.com", password: "12345678" }, entry.next);

    assert.equal(calls[0]?.url, `${API}/auth/register`);
    assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), {
      applicationId: "app-1",
      platform: "web",
      email: "olena@example.com",
      password: "12345678",
      name: "olena",
    });
    assert.equal(calls[0]?.init.credentials, "omit");
    assert.equal(calls[1]?.url, `${API}/auth/handoff`);
    assert.deepEqual(JSON.parse(String(calls[1]?.init.body)), { refreshToken: "site-refresh" });
    assert.equal(url, handoffUrl(APP, "t1", entry.next));
  });

  it("signs in without a name", async () => {
    const calls = answering(json(200, SESSION), json(200, { ticket: "t2" }));

    await passwordHandoff(config, "signIn", { email: "olena@example.com", password: "12345678" }, "/");

    assert.equal(calls[0]?.url, `${API}/auth/login`);
    assert.equal("name" in JSON.parse(String(calls[0]?.init.body)), false);
  });

  it("says why the API refused, and never asks for a ticket then", async () => {
    const cases: [Response, string][] = [
      [json(401, { code: "auth.invalid_credentials" }), "invalidCredentials"],
      [json(409, { code: "user.email_already_exists" }), "emailTaken"],
      [json(409, { code: "auth.account_uses_other_sign_in" }), "otherSignIn"],
      [json(429, { code: "http.too_many_requests" }), "rateLimited"],
      [new Response("oops", { status: 500 }), "generic"],
    ];
    for (const [response, failure] of cases) {
      const calls = answering(response);
      await assert.rejects(
        passwordHandoff(config, "signIn", { email: "olena@example.com", password: "12345678" }, "/"),
        (error: unknown) => error instanceof WebAppAuthError && error.failure === failure,
      );
      assert.equal(calls.length, 1);
    }
  });

  it("reports a dropped connection as such", async () => {
    answering();
    await assert.rejects(
      passwordHandoff(config, "signIn", { email: "olena@example.com", password: "12345678" }, "/"),
      (error: unknown) => error instanceof WebAppAuthError && error.failure === "network",
    );
  });
});

describe("socialSignInUrl", () => {
  it("starts the provider for the web app path it must land on", async () => {
    const calls = answering(json(200, { url: "https://accounts.google.test/o?state=s" }));

    const url = await socialSignInUrl(config, "google", entry.next);

    const started = new URL(calls[0]?.url ?? "");
    assert.equal(started.origin + started.pathname, `${API}/auth/google/start`);
    assert.deepEqual(Object.fromEntries(started.searchParams), { applicationId: "app-1", platform: "web", next: entry.next });
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(url, "https://accounts.google.test/o?state=s");
  });

  it("reads Apple's start, which also names its return", async () => {
    answering(json(200, { url: "https://appleid.apple.test/auth", returnUrl: `${APP}/auth/handoff` }));
    assert.equal(await socialSignInUrl(config, "apple", "/"), "https://appleid.apple.test/auth");
  });
});
