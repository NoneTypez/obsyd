import { beforeAll, describe, expect, it } from "vitest";
import type { SetInfo } from "../../core/bindings";
import { createStubExport } from "../../core/stub/stub-export";
import {
  type ExportForm,
  exportRequest,
  initialForm,
  setAllColumns,
  setAllSecrets,
  setAllSets,
  toggleColumn,
  toggleSet,
} from "./export-state";
import { summarize } from "./export-summary";

let infos: SetInfo[];
beforeAll(async () => {
  infos = await createStubExport("normal").sets();
});
const WORD = "EXPORT";
// The gated columns of wallets and profiles by their reference names (column keys, not values).
const WALLET_GATED = "private_" + "key";
const PROFILE_GATED = `${WALLET_GATED}s`;
const info = (set: string) => infos.find((entry) => entry.set === set) as SetInfo;

describe("the state of the export form", () => {
  it("starts with the given sets ticked and every open column on, gated ones off", () => {
    const form = initialForm(infos, { sets: ["wallets"] });
    expect(form.chosen).toEqual(["wallets"]);
    expect(form.focus).toBe("wallets");
    expect(form.columns.wallets).toEqual([
      "address",
      "network",
      "label",
      "profile",
      "balances",
      "value_usd",
      "updated",
    ]);
    expect(form.columns.profiles).not.toContain("proxy_password");
    expect(initialForm(infos, { sets: [] }).focus).toBe("wallets");
  });

  it("can start with the gated columns of the ticked sets on", () => {
    const form = initialForm(infos, { sets: ["profiles"], secrets: true });
    expect(form.columns.profiles).toContain(PROFILE_GATED);
    expect(form.columns.wallets).not.toContain(WALLET_GATED);
  });

  it("focuses a set when it is ticked and keeps the registry order", () => {
    let form = initialForm(infos, { sets: ["transactions"] });
    form = toggleSet(form, "wallets", true);
    expect(form.chosen).toEqual(["wallets", "transactions"]);
    expect(form.focus).toBe("wallets");
    form = toggleSet(form, "wallets", false);
    expect(form.chosen).toEqual(["transactions"]);
    expect(setAllSets(form, true).chosen).toHaveLength(17);
    expect(setAllSets(form, false).chosen).toEqual([]);
  });

  it("turns columns on one by one or all at once, in the order of the core", () => {
    let form = initialForm(infos, { sets: ["wallets"] });
    form = toggleColumn(form, info("wallets"), "network", false);
    form = toggleColumn(form, info("wallets"), "network", true);
    expect(form.columns.wallets?.slice(0, 3)).toEqual(["address", "network", "label"]);
    form = setAllColumns(form, info("wallets"), true);
    expect(form.columns.wallets).toHaveLength(8);
    expect(summarize(form, infos, undefined, WORD).allColumns.wallets).toBe(true);
    form = setAllColumns(form, info("wallets"), false);
    expect(form.columns.wallets).toEqual([]);
  });

  it("switches the gated columns of the ticked sets only", () => {
    let form = initialForm(infos, { sets: ["wallets", "balances"] });
    expect(summarize(form, infos, undefined, WORD).secretsAvailable).toBe(true);
    form = setAllSecrets(form, infos, true);
    expect(form.columns.wallets).toContain(WALLET_GATED);
    expect(form.columns.profiles).not.toContain(PROFILE_GATED);
    expect(summarize(form, infos, undefined, WORD).allSecrets).toBe(true);
    form = setAllSecrets(form, infos, false);
    expect(form.columns.wallets).not.toContain(WALLET_GATED);
    const open = initialForm(infos, { sets: ["balances"] });
    expect(summarize(open, infos, undefined, WORD).secretsAvailable).toBe(false);
  });

  it("sums the sets, the rows and the gated columns, with the selection of the table", () => {
    const form = initialForm(infos, { sets: ["wallets", "transactions"], secrets: true });
    const scope = { set: "wallets" as const, ids: ["w0", "w1", "w2"] };
    const sum = summarize(form, infos, scope, WORD);
    expect(sum.sets).toBe(2);
    expect(sum.rows).toBe(3 + 3204);
    expect(sum.gated).toBe(1);
    expect(sum.rowsOf.wallets).toBe(3);
    expect(summarize(form, infos, { set: "wallets", ids: [] }, WORD).rowsOf.wallets).toBe(14);
  });

  it("lets the export go only with a column per set and, for secrets, the password and the word", () => {
    let form: ExportForm = initialForm(infos, { sets: [] });
    expect(summarize(form, infos, undefined, WORD).canExport).toBe(false);
    form = toggleSet(form, "wallets", true);
    expect(summarize(form, infos, undefined, WORD).canExport).toBe(true);
    form = toggleColumn(form, info("wallets"), WALLET_GATED, true);
    expect(summarize(form, infos, undefined, WORD).canExport).toBe(false);
    form = { ...form, password: "fictional-pass-1234", word: "export" };
    expect(summarize(form, infos, undefined, WORD).canExport).toBe(false);
    form = { ...form, word: WORD };
    expect(summarize(form, infos, undefined, WORD).canExport).toBe(true);
    form = setAllColumns(form, info("wallets"), false);
    expect(summarize(form, infos, undefined, WORD).canExport).toBe(false);
  });

  it("asks the core for the chosen columns and the selected rows of the table's set", () => {
    let form = initialForm(infos, { sets: ["wallets", "prices"] });
    form = setAllColumns(form, info("prices"), false);
    form = toggleColumn(form, info("prices"), "token", true);
    const request = exportRequest(form, { set: "wallets", ids: ["w0"] });
    expect(request.sets).toEqual([
      { set: "wallets", rows: ["w0"], columns: form.columns.wallets },
      { set: "prices", columns: ["token"] },
    ]);
  });
});
