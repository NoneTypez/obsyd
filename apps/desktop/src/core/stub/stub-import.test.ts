import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubImport, DEMO_IMPORT, DEMO_KEY_FILE } from "./stub-import";
import { walletsPreset } from "./stub-wallets";

const at = (overlay: string) =>
  walletsPreset(parseDevParams(`?screen=wallets&state=normal&overlay=${overlay}`));

describe("the stub key file import (W04)", () => {
  it("chooses the file of the reference and gives its report with progress to the end", async () => {
    const stub = createStubImport(undefined);
    const seen: [number, number][] = [];
    stub.onImportProgress((done, total) => seen.push([done, total]));
    expect(await stub.pickKeyFile()).toEqual({ name: "keys-batch-03.txt", lines: 101 });
    expect(await stub.importKeys()).toEqual(DEMO_IMPORT);
    expect(seen).toEqual([[101, 101]]);
  });

  it("rejects every line in the all-rejected state, the reference lines first", async () => {
    const report = await createStubImport("import-allrejected").importKeys();
    expect(report.accepted).toBe(0);
    expect(report.refused.map((row) => row.line)).toEqual([14, 57, 91, 3, 4]);
  });

  it("stands at 46 % in the loading state until cancelled", async () => {
    const stub = createStubImport("import-loading");
    const seen: [number, number][] = [];
    stub.onImportProgress((done, total) => seen.push([done, total]));
    const running = stub.importKeys();
    expect(seen).toEqual([[46, DEMO_KEY_FILE.lines]]);
    await stub.cancelImport();
    await expect(running).rejects.toBe("Cancelled");
  });

  it("opens the import dialog at the step of each reference state", () => {
    for (const step of ["pick", "selected", "loading", "report", "allrejected"]) {
      expect(at(`import-${step}`)?.import).toBe(step);
    }
    expect(at("gen-config")?.import).toBeUndefined();
  });
});
