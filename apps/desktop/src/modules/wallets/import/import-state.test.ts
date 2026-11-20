import { describe, expect, it } from "vitest";
import { isAllRejected, percentOf, reasonKey } from "./import-state";

describe("the import dialog state (W04)", () => {
  it("names each reason of the core by one of the three catalog sentences", () => {
    expect(reasonKey("Format")).toBe("wl.imp.reason.format");
    expect(reasonKey("OutOfRange")).toBe("wl.imp.reason.format");
    expect(reasonKey("Duplicate")).toBe("wl.imp.reason.duplicate");
    expect(reasonKey("Network")).toBe("wl.imp.reason.network");
    expect(reasonKey("Unsupported")).toBe("wl.imp.reason.network");
  });

  it("counts progress in whole percents, the reference 46 of 101 lines reading 46", () => {
    expect(percentOf(46, 101)).toBe(46);
    expect(percentOf(101, 101)).toBe(100);
    expect(percentOf(0, 0)).toBe(0);
  });

  it("calls a report with no accepted key all rejected", () => {
    expect(isAllRejected({ accepted: 0, refused: [] })).toBe(true);
    expect(isAllRejected({ accepted: 1, refused: [{ line: 2, reason: "Format" }] })).toBe(false);
  });
});
