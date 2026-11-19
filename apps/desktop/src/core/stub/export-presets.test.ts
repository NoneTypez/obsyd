import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { exportPreset } from "./export-presets";
import states from "./states.json";
import { STUB_EXPORT_PASSWORD } from "./stub-export";

const preset = (query: string) => exportPreset(parseDevParams(query));
const SECRET_SETS = ["wallets", "profiles", "exchanges", "settings"];

describe("the export dialog in the reference states (C08)", () => {
  it("knows every export overlay of wallets, profiles and the Data tab", () => {
    const names = states
      .filter((entry) => /^(wallets|profiles|settings-data)/.test(entry.name))
      .filter((entry) => /(^|-)export/.test(entry.overlay ?? ""));
    expect(names).toHaveLength(21);
    for (const entry of names) expect(preset(entry.query), entry.name).toBeDefined();
    expect(preset("?screen=wallets&state=normal&overlay=assign")).toBeUndefined();
    expect(preset("?screen=settings&state=normal&overlay=st-export&tab=security")).toBeUndefined();
  });

  it("opens with the table's own set, or nothing ticked on the Data tab", () => {
    expect(preset("?screen=wallets&state=normal&overlay=export")).toEqual({
      start: { sets: ["wallets"], focus: "wallets" },
      submit: false,
    });
    expect(preset("?screen=profiles&state=normal&overlay=profile-export")?.start.sets).toEqual([
      "profiles",
    ]);
    expect(preset("?screen=settings&state=normal&overlay=data-export&tab=data")?.start).toEqual({
      sets: [],
      focus: "wallets",
    });
  });

  it("takes the selected rows of the table as the scope", () => {
    const selected = preset("?screen=wallets&state=selected&overlay=export&sel=w0%2Cw1%2Cw2");
    expect(selected?.scope).toEqual({ set: "wallets", ids: ["w0", "w1", "w2"] });
  });

  it("turns the secrets on, types the password and the word, and exports for the results", () => {
    const keys = preset("?screen=wallets&state=normal&overlay=export-keys");
    expect(keys?.start).toMatchObject({ secrets: true });
    expect(keys?.start.password).toBeUndefined();
    const ready = preset("?screen=profiles&state=normal&overlay=profile-export-keys-ready&lang=ru");
    expect(ready?.start).toMatchObject({ password: STUB_EXPORT_PASSWORD, word: "ЭКСПОРТ" });
    const done = preset("?screen=wallets&state=normal&overlay=export-done-keys");
    expect(done).toMatchObject({ submit: true, start: { secrets: true, word: "EXPORT" } });
  });

  it("chooses everything, a hand-picked choice or the sets with secrets on the Data tab", () => {
    const all = preset("?screen=settings&state=normal&overlay=data-export-all&tab=data");
    expect(all?.start.sets).toHaveLength(17);
    const select = preset("?screen=settings&state=normal&overlay=data-export-select&tab=data");
    expect(select?.start).toMatchObject({
      sets: ["wallets", "transactions", "run_events"],
      focus: "transactions",
      columns: { transactions: ["wallet", "hash", "token", "amount", "status", "time"] },
    });
    const keys = preset("?screen=settings&state=normal&overlay=data-export-keys&tab=data");
    expect(keys?.start).toMatchObject({ sets: SECRET_SETS, focus: "profiles", secrets: true });
    const done = preset("?screen=settings&state=normal&overlay=data-export-done-keys&tab=data");
    expect(done).toMatchObject({ submit: true, start: { sets: SECRET_SETS } });
    expect(
      preset("?screen=settings&state=normal&overlay=data-export-done&tab=data")?.start.sets,
    ).toHaveLength(17);
  });
});
