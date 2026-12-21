import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { openCodeOfPath, openDeviceOf, paramsKeyOf, playStoreLink, rememberLink, rememberedLink } from "./open-in-app.ts";

const memory = () => {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
};

const LINK = { code: "K7MQ9X", url: "https://dzing.money/open/K7MQ9X", expiresAt: "2027-01-17T10:00:00.000Z" };

describe("open in app", () => {
  it("tells a phone from a computer, an iPad on desktop mode included", () => {
    assert.equal(openDeviceOf("Mozilla/5.0 (Linux; Android 14; Pixel 8)"), "android");
    assert.equal(openDeviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "ios");
    assert.equal(openDeviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), "ios");
    assert.equal(openDeviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0), "desktop");
  });

  it("keeps a link for the params it was made for, until it expires", () => {
    const storage = memory();
    const params = paramsKeyOf({ currency: "EUR", income: 2000 });
    rememberLink(storage, "open:50-30-20", LINK, params);
    const now = new Date("2026-12-18T10:00:00.000Z");

    assert.deepEqual(rememberedLink(storage, "open:50-30-20", params, now), LINK);
    assert.equal(rememberedLink(storage, "open:50-30-20", paramsKeyOf({ currency: "EUR", income: 2500 }), now), null);
    assert.equal(rememberedLink(storage, "open:50-30-20", params, new Date("2027-01-18T00:00:00.000Z")), null);
    assert.equal(rememberedLink(storage, "open:other", params, now), null);
  });

  it("forgets what does not read back as a link", () => {
    const storage = memory();
    storage.setItem("open:x", "{broken");
    assert.equal(rememberedLink(storage, "open:x", "{}", new Date()), null);
    storage.setItem("open:x", JSON.stringify({ ...LINK, code: "K7MQ0X", paramsKey: "{}" }));
    assert.equal(rememberedLink(storage, "open:x", "{}", new Date("2026-12-18")), null);
  });

  it("hands the code and the campaign to Google Play as the install referrer", () => {
    const link = playStoreLink("https://play.google.com/store/apps/details?id=money.dzing.app", "catalog_code", "K7MQ9X", {
      utm_source: "dzing.money",
      utm_campaign: "50-30-20",
    });
    const url = new URL(link);
    assert.equal(url.searchParams.get("id"), "money.dzing.app");
    assert.equal(url.searchParams.get("referrer"), "catalog_code=K7MQ9X&utm_source=dzing.money&utm_campaign=50-30-20");
  });

  it("reads the code at the end of an /open/ path", () => {
    assert.equal(openCodeOfPath("/open/k7mq9x/"), "K7MQ9X");
    assert.equal(openCodeOfPath("/open/"), null);
    assert.equal(openCodeOfPath("/open/K7MQ0X"), null);
  });
});
