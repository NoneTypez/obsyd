import { describe, expect, it } from "vitest";
import {
  entryParams,
  loadStates,
  resolveEntry,
  SelectionError,
  type StateEntry,
  selectState,
} from "./select.ts";

const entry = (name: string, query: string): StateEntry => {
  const [screen = "", state = ""] = name.split("__");
  return {
    id: 1,
    module: 0,
    screen,
    state,
    name,
    query,
    shots: { en: `${name}__en.png`, ru: `${name}__ru.png` },
  };
};

const states: StateEntry[] = [
  entry("welcome__normal", "?screen=welcome&state=normal"),
  entry("wallets__normal", "?screen=wallets&state=normal"),
  entry("wallets__normal__panel", "?screen=wallets&state=normal&overlay=wallet-panel"),
  entry(
    "wallets__normal__panel-history",
    "?screen=wallets&state=normal&overlay=wallet-panel&tab=history",
  ),
  entry("profile__normal__overview", "?screen=profile&state=normal&tab=overview"),
  entry("profile__normal__proxy", "?screen=profile&state=normal&tab=proxy"),
];

describe("entryParams", () => {
  it("returns the query parameters without screen and state", () => {
    expect(entryParams(states[3] as StateEntry)).toEqual({
      overlay: "wallet-panel",
      tab: "history",
    });
    expect(entryParams(states[0] as StateEntry)).toEqual({});
  });
});

describe("selectState", () => {
  it("finds a record by screen and state", () => {
    expect(selectState(states, { screen: "welcome", state: "normal", params: {} }).name).toBe(
      "welcome__normal",
    );
  });

  it("prefers the plain record when the request names no other parameters", () => {
    expect(selectState(states, { screen: "wallets", state: "normal", params: {} }).name).toBe(
      "wallets__normal",
    );
  });

  it("narrows the choice with extra parameters", () => {
    const found = selectState(states, {
      screen: "wallets",
      state: "normal",
      params: { overlay: "wallet-panel" },
    });
    expect(found.name).toBe("wallets__normal__panel");
    const tab = selectState(states, {
      screen: "profile",
      state: "normal",
      params: { tab: "proxy" },
    });
    expect(tab.name).toBe("profile__normal__proxy");
  });

  it("lists the candidates when the request is ambiguous", () => {
    const run = () => selectState(states, { screen: "profile", state: "normal", params: {} });
    expect(run).toThrow(SelectionError);
    expect(run).toThrow(/profile__normal__overview[\s\S]*profile__normal__proxy/);
  });

  it("reports an unknown screen with the screens that exist", () => {
    expect(() => selectState(states, { screen: "nope", state: "normal", params: {} })).toThrow(
      /unknown screen "nope".*profile.*wallets.*welcome/s,
    );
  });

  it("reports an unknown state with the states of that screen", () => {
    expect(() => selectState(states, { screen: "welcome", state: "weird", params: {} })).toThrow(
      /no state "weird" for welcome.*normal/s,
    );
  });

  it("finds a record added to the list without any code change", () => {
    const added = [...states, entry("welcome__brand-new", "?screen=welcome&state=brand-new")];
    expect(selectState(added, { screen: "welcome", state: "brand-new", params: {} }).name).toBe(
      "welcome__brand-new",
    );
  });
});

describe("loadStates", () => {
  it("reads the real list: 472 unique names, welcome__normal among them", () => {
    const real = loadStates();
    expect(real).toHaveLength(472);
    expect(new Set(real.map((e) => e.name)).size).toBe(472);
    expect(selectState(real, { screen: "welcome", state: "normal", params: {} }).shots.ru).toBe(
      "welcome__normal__ru.png",
    );
  });
});

describe("resolveEntry", () => {
  const sizeAndLangs = { langs: ["en" as const], size: { width: 1440, height: 900 }, params: {} };

  it("resolves a screen and a state", () => {
    expect(resolveEntry(states, { ...sizeAndLangs, screen: "welcome", state: "normal" }).name).toBe(
      "welcome__normal",
    );
  });

  it("resolves a state name", () => {
    expect(resolveEntry(states, { ...sizeAndLangs, name: "wallets__normal" }).name).toBe(
      "wallets__normal",
    );
  });
});
