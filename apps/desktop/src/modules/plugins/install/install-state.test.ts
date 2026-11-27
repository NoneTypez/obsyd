import { describe, expect, it } from "vitest";
import { DEMO_INSTALL } from "../../../core/stub/plugins-demo";
import { afterCheck, expectedOf, stepsOf } from "./install-state";

const folder = DEMO_INSTALL.plugin.folder;
const pkg = DEMO_INSTALL.plugin.package;

describe("the install wizard (PL04)", () => {
  it("takes an empty expected hash as none, hex of up to 64 digits as given, anything else as invalid", () => {
    expect(expectedOf("  ")).toEqual({ ok: true, value: null });
    expect(expectedOf(" 9C41e0a7 ")).toEqual({ ok: true, value: "9C41e0a7" });
    expect(expectedOf("xyz")).toEqual({ ok: false });
    expect(expectedOf("a".repeat(65))).toEqual({ ok: false });
  });

  it("goes to confirm, to the problems or to the mismatch by the answer of the check", () => {
    expect(afterCheck(folder, "", { Passed: pkg })).toEqual({
      kind: "confirm",
      folder,
      package: pkg,
      trusted: false,
      busy: false,
    });
    const problems = [
      {
        code: "manifest" as const,
        rule: "missing" as const,
        file: "manifest.json",
        line: null,
        field: "version",
      },
    ];
    expect(afterCheck(folder, "", { Refused: { problems, files: 7 } })).toEqual({
      kind: "error",
      folder: { ...folder, files: 7 },
      problems,
      changed: false,
    });
    expect(afterCheck(folder, "9c41", { Mismatch: { computed: "abc", files: 6 } })).toEqual({
      kind: "mismatch",
      folder,
      entered: "9c41",
      computed: "abc",
    });
  });

  it("marks the steps: choose, check, confirm", () => {
    const states = (step: Parameters<typeof stepsOf>[0]) => stepsOf(step).map((s) => s.state);
    expect(states({ kind: "pick" })).toEqual(["current", "todo", "todo"]);
    expect(states({ kind: "picked", folder, expected: "" })).toEqual(["current", "todo", "todo"]);
    expect(states({ kind: "checking", folder, expected: "" })).toEqual(["done", "current", "todo"]);
    expect(states({ kind: "mismatch", folder, entered: "", computed: "" })).toEqual([
      "done",
      "current",
      "todo",
    ]);
    expect(states({ kind: "confirm", folder, package: pkg, trusted: false, busy: false })).toEqual([
      "done",
      "done",
      "current",
    ]);
  });
});
