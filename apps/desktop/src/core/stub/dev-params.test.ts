import { describe, expect, it } from "vitest";
import { isKnownState, parseDevParams } from "./dev-params";

describe("parseDevParams", () => {
  it("reads screen, state, overlay and language", () => {
    expect(parseDevParams("?screen=wallets&state=normal&overlay=wallet-panel&lang=ru")).toEqual({
      screen: "wallets",
      state: "normal",
      overlay: "wallet-panel",
      lang: "ru",
      extra: {},
    });
  });

  it("falls back to English for a missing or unknown language", () => {
    expect(parseDevParams("?screen=welcome&state=normal").lang).toBe("en");
    expect(parseDevParams("?lang=de").lang).toBe("en");
  });

  it("keeps the other reference parameters in extra", () => {
    const found = parseDevParams("?screen=profile&state=normal&tab=proxy&freeze&net=ok");
    expect(found.extra).toEqual({ tab: "proxy", freeze: "", net: "ok" });
  });

  it("returns no screen when the query is empty", () => {
    expect(parseDevParams("")).toMatchObject({ screen: undefined, state: undefined, lang: "en" });
  });
});

describe("isKnownState", () => {
  it("accepts a screen and state of the reference list", () => {
    expect(isKnownState(parseDevParams("?screen=welcome&state=normal"))).toBe(true);
  });

  it("rejects an unknown state and a missing screen", () => {
    expect(isKnownState(parseDevParams("?screen=welcome&state=weird"))).toBe(false);
    expect(isKnownState(parseDevParams(""))).toBe(false);
  });
});
