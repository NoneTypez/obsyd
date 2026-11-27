import { describe, expect, it } from "vitest";
import type { RunPluginOption, RunProjectOption } from "../../../core/runs-service";
import {
  ALL_TARGETS,
  checkLimits,
  countOf,
  defaultLimits,
  limitsFormOf,
  parseUsd,
  pluginChoices,
  stepStates,
} from "./new-run-state";

const DEFAULT_LIMITS = defaultLimits((plain) => `$${plain}`);

const plugin = (id: string, enabled = true): RunPluginOption => ({
  id,
  name: id,
  version: "1.2.0",
  enabled,
});

const project: RunProjectOption = {
  id: "nebula",
  name: "Nebula L2",
  status: "claim",
  profiles: 52,
  plugins: ["claim", "check", "off"],
};

describe("the spend as a person types it", () => {
  it("drops the dollar sign and the thousands separators", () => {
    expect(parseUsd("$800")).toBe("800");
    expect(parseUsd("$6,000")).toBe("6000");
    expect(parseUsd(" 12.5 ")).toBe("12.5");
  });

  it("reads the Russian form: a space for thousands, a comma before cents, the sign after", () => {
    expect(parseUsd("6\u00a0000\u00a0$")).toBe("6000");
    expect(parseUsd("250,5 $")).toBe("250.5");
  });

  it("is missing when empty and invalid when not an amount above zero", () => {
    expect(parseUsd("")).toBeNull();
    expect(parseUsd("$")).toBeNull();
    for (const text of ["abc", "0", "1.234", "-5", "1e3"]) expect(parseUsd(text)).toBe("invalid");
  });
});

describe("the three limits", () => {
  it("the defaults of the reference pass", () => {
    const check = checkLimits(DEFAULT_LIMITS);
    expect(check.input).toEqual({ maxUsd: "800", maxActions: 150, hours: 6 });
    expect(check.missing).toBe(false);
  });

  it("each empty limit is required and nothing can be sent", () => {
    const check = checkLimits({ maxUsd: "", maxActions: "", hours: "" });
    expect(check.issues).toEqual({ maxUsd: "required", maxActions: "required", hours: "required" });
    expect(check.missing).toBe(true);
    expect(check.input).toBeNull();
  });

  it("a spend above the $5 000 ceiling is refused, the ceiling itself is not", () => {
    expect(checkLimits({ ...DEFAULT_LIMITS, maxUsd: "$6,000" }).issues.maxUsd).toBe("ceiling");
    expect(checkLimits({ ...DEFAULT_LIMITS, maxUsd: "$5,000.01" }).issues.maxUsd).toBe("ceiling");
    expect(checkLimits({ ...DEFAULT_LIMITS, maxUsd: "$5,000" }).input?.maxUsd).toBe("5000");
  });

  it("actions from 1 and hours from 1 to 168", () => {
    expect(checkLimits({ ...DEFAULT_LIMITS, maxActions: "0" }).issues.maxActions).toBe("invalid");
    expect(checkLimits({ ...DEFAULT_LIMITS, hours: "169" }).issues.hours).toBe("invalid");
    expect(checkLimits({ ...DEFAULT_LIMITS, hours: "168" }).input?.hours).toBe(168);
  });

  it("a run like this one fills the form with its limits", () => {
    const money = (plain: string) => `$${plain}`;
    expect(limitsFormOf({ maxUsd: "250.5", maxActions: 40, hours: 3 }, money)).toEqual({
      maxUsd: "$250.5",
      maxActions: "40",
      hours: "3",
    });
  });
});

describe("the plugins of a project", () => {
  it("lists the project's own first, then the other enabled, and a disabled one cannot be chosen", () => {
    const all = [plugin("bridge"), plugin("check"), plugin("claim"), plugin("off", false)];
    const choices = pluginChoices(project, all);
    expect(choices.map((c) => c.value)).toEqual(["claim", "check", "bridge", "off"]);
    expect(choices[0]?.label).toBe("claim v1.2.0");
    expect(choices.find((c) => c.value === "off")?.disabled).toBe(true);
    expect(choices.filter((c) => c.disabled)).toHaveLength(1);
  });
});

describe("how many targets", () => {
  it("an empty field takes every target; a number from 1; anything else is invalid", () => {
    expect(countOf("")).toBe(ALL_TARGETS);
    expect(countOf("50")).toBe(50);
    for (const text of ["0", "x", "1.5"]) expect(countOf(text)).toBeNull();
  });
});

describe("the steps", () => {
  it("the steps before are done, the current one is current", () => {
    expect(stepStates("limits")).toEqual([
      { step: "project", state: "done" },
      { step: "targets", state: "done" },
      { step: "limits", state: "current" },
      { step: "preview", state: "todo" },
      { step: "permit", state: "todo" },
    ]);
  });
});
