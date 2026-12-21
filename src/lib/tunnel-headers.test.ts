import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tunnelHeaders } from "./tunnel-headers";

describe("tunnelHeaders", () => {
  it("skips the ngrok warning page for the stand's tunnel", () => {
    assert.deepEqual(tunnelHeaders("https://intermanorial-bioclimatological-laurinda.ngrok-free.dev/public/fluxo/sets/x"), {
      "ngrok-skip-browser-warning": "1",
    });
    assert.deepEqual(tunnelHeaders("https://abc.ngrok.app"), { "ngrok-skip-browser-warning": "1" });
  });

  it("adds nothing for production, local hosts, look-alikes and broken urls", () => {
    ["https://api.fluxo.today/public/fluxo/sets/x", "http://localhost:1224", "https://ngrok-free.dev.evil.com", "not a url"].forEach((url) => {
      assert.deepEqual(tunnelHeaders(url), {});
    });
  });
});
