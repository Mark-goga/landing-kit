import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createTurnstile } from "./turnstile.ts";

const settled = () => new Promise((resolve) => setImmediate(resolve));

describe("the Turnstile check behind a button", () => {
  let options;

  beforeEach(() => {
    globalThis.window = {
      turnstile: {
        render: (_container, given) => {
          options = given;
          return "widget";
        },
        reset: () => undefined,
        execute: () => undefined,
      },
    };
  });

  afterEach(() => {
    delete globalThis.window;
  });

  it("gives the token of a passed check", async () => {
    const token = createTurnstile("key", {}).token();
    await settled();
    options.callback("t-1");
    assert.equal(await token, "t-1");
  });

  it("fails on a refused, timed out or unsupported check, and can be asked again", async () => {
    const turnstile = createTurnstile("key", {});
    for (const name of ["error-callback", "timeout-callback", "unsupported-callback"]) {
      const token = turnstile.token();
      await settled();
      const refused = assert.rejects(token, /turnstile/);
      options[name]();
      await refused;
    }
    const again = turnstile.token();
    await settled();
    options.callback("t-2");
    assert.equal(await again, "t-2");
  });

  it("gives up on a silent check, but waits for a visitor who was asked to act", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const silent = createTurnstile("key", {}).token();
    await settled();
    const refused = assert.rejects(silent, /no answer/);
    context.mock.timers.tick(20_000);
    await refused;

    const asked = createTurnstile("key", {}).token();
    await settled();
    options["before-interactive-callback"]();
    context.mock.timers.tick(120_000);
    options.callback("t-3");
    assert.equal(await asked, "t-3");
  });
});
