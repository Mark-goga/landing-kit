// Cloudflare Turnstile run invisibly and loaded only when a page first needs it: every request
// that a token guards asks for a fresh one, because the server spends it.
type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  execute: (widget: string) => void;
  reset: (widget: string) => void;
};

// The site's own Turnstile typing (landing-kit env.d.ts) covers only what the support form uses.
const loadedApi = (): TurnstileApi | undefined => Reflect.get(window, "turnstile") as TurnstileApi | undefined;

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** How long a check may stay silent before the button gives up; a check that asks the visitor to act has no limit here. */
const SILENT_LIMIT_MS = 20_000;

let loading: Promise<TurnstileApi> | null = null;

const loadApi = (): Promise<TurnstileApi> => {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const ready = loadedApi();
    if (ready) {
      resolve(ready);
      return;
    }
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      const api = loadedApi();
      if (api) resolve(api);
      else reject(new Error("turnstile missing"));
    };
    script.onerror = () => reject(new Error("turnstile failed to load"));
    document.head.append(script);
  });
  return loading;
};

export const createTurnstile = (siteKey: string, container: HTMLElement) => {
  let widget: string | null = null;
  let pending: { resolve: (token: string) => void; reject: (error: Error) => void } | null = null;
  let silence: ReturnType<typeof setTimeout> | undefined;

  const succeed = (token: string) => {
    clearTimeout(silence);
    pending?.resolve(token);
    pending = null;
  };

  const fail = (reason: string) => {
    clearTimeout(silence);
    pending?.reject(new Error(reason));
    pending = null;
  };

  const ensureWidget = async (): Promise<{ api: TurnstileApi; widget: string }> => {
    const api = await loadApi();
    widget ??= api.render(container, {
      sitekey: siteKey,
      execution: "execute",
      appearance: "interaction-only",
      callback: succeed,
      "error-callback": () => fail("turnstile error"),
      "timeout-callback": () => fail("turnstile timed out"),
      "unsupported-callback": () => fail("turnstile does not support this browser"),
      "before-interactive-callback": () => clearTimeout(silence),
    });
    return { api, widget };
  };

  return {
    warm(): void {
      if (siteKey) void loadApi().catch(() => undefined);
    },
    async token(): Promise<string> {
      if (!siteKey) return "local";
      const { api, widget: id } = await ensureWidget();
      const token = new Promise<string>((resolve, reject) => {
        pending = { resolve, reject };
      });
      clearTimeout(silence);
      silence = setTimeout(() => fail("turnstile gave no answer"), SILENT_LIMIT_MS);
      api.reset(id);
      api.execute(id);
      return token;
    },
  };
};
