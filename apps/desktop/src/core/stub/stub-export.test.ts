import { describe, expect, it } from "vitest";
import type { ExportError } from "../bindings";
import { createStubExport, STUB_EXPORT_PASSWORD } from "./stub-export";
import { STUB_PASSWORD } from "./stub-vault";

async function refusal(promise: Promise<unknown>): Promise<ExportError | "resolved"> {
  try {
    await promise;
    return "resolved";
  } catch (error) {
    return error as ExportError;
  }
}

describe("the export of the stub core", () => {
  it("lists the 17 data sets of the reference with their columns and row counts", async () => {
    const sets = await createStubExport("normal").sets();
    expect(sets).toHaveLength(17);
    expect(sets[0]?.set).toBe("wallets");
    expect(sets[0]?.rows).toBe(14);
    const gated = sets[0]?.columns.filter((column) => column.gated).map((c) => c.key);
    // check:secrets-allow: a column name of the reference, never a value
    expect(gated).toEqual(["private_key"]);
    const many = await createStubExport("many").sets();
    expect(many.find((info) => info.set === "wallets")?.rows).toBe(1200);
    expect(many.find((info) => info.set === "profiles")?.rows).toBe(520);
  });

  it("previews the chosen rows with every gated cell left empty", async () => {
    const exp = createStubExport("normal");
    const [wallets] = await exp.preview({ sets: [{ set: "wallets", rows: ["w0", "w2"] }] });
    // check:secrets-allow: a column name of the reference, never a value
    expect(wallets?.columns.at(-1)).toBe("private_key");
    expect(wallets?.rows).toHaveLength(1);
    expect(wallets?.rows[0]?.[2]).toBe("Farm 014 · EVM");
    expect(wallets?.rows[0]?.at(-1)).toBeNull();
    expect(wallets?.total).toBe(2);
    const [all] = await exp.preview({ sets: [{ set: "transactions" }] });
    expect(all?.total).toBe(3204);
  });

  it("names a file for one set and a folder for several", async () => {
    const exp = createStubExport("normal");
    expect(exp.fileDate()).toBe("2026-11-13");
    expect(await exp.pickPlace(["exchange_addresses"])).toEqual({
      name: "obsyd-exchange-addresses-2026-11-13.csv",
      folder: false,
    });
    expect(await exp.pickPlace(["wallets", "profiles"])).toEqual({
      name: "obsyd-export-2026-11-13",
      folder: true,
    });
  });

  it("exports only after a place is picked and reports names and counts", async () => {
    const exp = createStubExport("normal");
    const request = { sets: [{ set: "wallets" as const, columns: ["address", "label"] }] };
    expect(await refusal(exp.run(request, null, null))).toBe("NoPlace");
    await exp.pickPlace(["wallets", "profiles"]);
    expect(await refusal(exp.run(request, null, null))).toBe("PlaceMismatch");
    await exp.pickPlace(["wallets"]);
    expect(await exp.run(request, null, null)).toEqual({
      name: "obsyd-wallets-2026-11-13.csv",
      files: 1,
      rows: 14,
      columns: 2,
      gatedColumns: 0,
    });
    // a success forgets the place
    expect(await refusal(exp.run(request, null, null))).toBe("NoPlace");
  });

  it("asks for the password and the word before a gated column", async () => {
    const exp = createStubExport("normal");
    const request = { sets: [{ set: "wallets" as const }, { set: "settings" as const }] };
    await exp.pickPlace(["wallets", "settings"]);
    expect(await refusal(exp.run(request, null, "EXPORT"))).toBe("ConfirmationRequired");
    expect(await refusal(exp.run(request, STUB_PASSWORD, "EXPORTS"))).toBe("WrongWord");
    expect(await refusal(exp.run(request, "fictional-wrong-1", "EXPORT"))).toBe("WrongPassword");
    const report = await exp.run(request, STUB_EXPORT_PASSWORD, "ЭКСПОРТ");
    expect(report).toMatchObject({ name: "obsyd-export-2026-11-13", files: 2, rows: 45 });
    expect(report.columns).toBe(12);
    expect(report.gatedColumns).toBe(2);
  });

  it("refuses an empty choice", async () => {
    const exp = createStubExport("normal");
    await exp.pickPlace(["wallets"]);
    const empty = { sets: [{ set: "wallets" as const, columns: [] }] };
    expect(await refusal(exp.run(empty, null, null))).toBe("NothingChosen");
  });

  it("lets the Data tab of Settings load or fail as its reference state says (O02)", async () => {
    const pending = createStubExport("loading", "en", { listing: true }).sets();
    const settled = await Promise.race([pending.then(() => "answered"), tick()]);
    expect(settled).toBe("still");
    expect(await refusal(createStubExport("error", "en", { listing: true }).sets())).not.toBe(
      "resolved",
    );
    expect(await createStubExport("loading").sets()).toHaveLength(17);
  });
});

function tick(): Promise<string> {
  return new Promise((resolve) => setTimeout(() => resolve("still"), 20));
}
