// Headers a development tunnel needs before it lets a browser through (the same rule as
// tunnelHeaders in the monorepo's @repo/contracts). A free ngrok endpoint answers any request with
// a browser's User-Agent with its own warning page, which has no CORS headers, so every API call
// from the site to the stand (`pnpm stand:fluxo`) would fail as a CORS error. Production hosts
// get no extra header, so their requests stay simple and need no preflight.
const NGROK_HOST = /(^|\.)ngrok(-free)?\.(dev|app|io)$/;

export const tunnelHeaders = (url: string): Record<string, string> =>
  URL.canParse(url) && NGROK_HOST.test(new URL(url).hostname) ? { "ngrok-skip-browser-warning": "1" } : {};
