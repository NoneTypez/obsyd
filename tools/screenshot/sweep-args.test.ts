import { describe, expect, it } from "vitest";
import type { StateEntry } from "./select.ts";
import { parseSweepArgs, pickStates } from "./sweep-args.ts";

const entry = (screen: string, state: string): StateEntry => ({
  id: 0,
  module: 0,
  screen,
  state,
  name: `${screen}__${state}`,
  query: `?screen=${screen}&state=${state}`,
  shots: { en: `${screen}__${state}__en.png`, ru: `${screen}__${state}__ru.png` },
});
const STATES = [entry("wallets", "normal"), entry("wallets", "empty"), entry("runs", "normal")];

describe("parseSweepArgs", () => {
  it("sweeps everything with 4 jobs, the small window and pictures by default", () => {
    expect(parseSweepArgs([])).toEqual({
      screens: [],
      names: [],
      jobs: 4,
      fit: true,
      a11y: true,
      compare: true,
    });
  });

  it("reads screens, names, jobs and the switches", () => {
    expect(
      parseSweepArgs([
        "--screen",
        "wallets,runs",
        "--name",
        "runs__normal",
        "--jobs",
        "2",
        "--no-fit",
        "--no-a11y",
        "--no-compare",
      ]),
    ).toEqual({
      screens: ["wallets", "runs"],
      names: ["runs__normal"],
      jobs: 2,
      fit: false,
      a11y: false,
      compare: false,
    });
  });

  it("refuses an unknown flag or a bad number of jobs", () => {
    expect(() => parseSweepArgs(["--size", "1x1"])).toThrow(/--size/);
    expect(() => parseSweepArgs(["--jobs", "0"])).toThrow(/jobs/);
  });
});

describe("pickStates", () => {
  it("keeps the reference order and narrows by screen and name", () => {
    expect(pickStates(STATES, parseSweepArgs([])).map((s) => s.name)).toEqual([
      "wallets__normal",
      "wallets__empty",
      "runs__normal",
    ]);
    expect(pickStates(STATES, parseSweepArgs(["--screen", "wallets"])).length).toBe(2);
    expect(
      pickStates(STATES, parseSweepArgs(["--name", "runs__normal"])).map((s) => s.name),
    ).toEqual(["runs__normal"]);
  });

  it("refuses a screen or a state that the reference does not have", () => {
    expect(() => pickStates(STATES, parseSweepArgs(["--screen", "nowhere"]))).toThrow(/nowhere/);
    expect(() => pickStates(STATES, parseSweepArgs(["--name", "runs__gone"]))).toThrow(
      /runs__gone/,
    );
  });
});
