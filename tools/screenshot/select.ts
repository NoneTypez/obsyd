import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ScreenshotArgs } from "./args.ts";

// One record of the reference state list (copied from the frozen reference, one record per screenshot).
export interface StateEntry {
  id: number;
  module: number;
  screen: string;
  state: string;
  name: string;
  query: string;
  shots: { en: string; ru: string };
}

export interface StateRequest {
  screen: string;
  state: string;
  /** Extra URL parameters such as overlay, tab or target. */
  params: Record<string, string>;
}

export class SelectionError extends Error {}

export const STATES_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "apps",
  "desktop",
  "src",
  "core",
  "stub",
  "states.json",
);

export function loadStates(file: string = STATES_FILE): StateEntry[] {
  return JSON.parse(readFileSync(file, "utf8")) as StateEntry[];
}

/** The URL parameters of a record other than screen and state. */
export function entryParams(entry: StateEntry): Record<string, string> {
  const params = Object.fromEntries(new URLSearchParams(entry.query));
  delete params.screen;
  delete params.state;
  return params;
}

function describe(entry: StateEntry): string {
  const extra = Object.entries(entryParams(entry)).map(([key, value]) => `${key}=${value}`);
  return `  ${entry.name}${extra.length > 0 ? `  (${extra.join(", ")})` : ""}`;
}

function matches(entry: StateEntry, params: Record<string, string>): boolean {
  const have = entryParams(entry);
  return Object.entries(params).every(([key, value]) => have[key] === value);
}

function distinct(values: string[]): string {
  return [...new Set(values)].sort().join(", ");
}

/**
 * Finds the one record for a request. Several records can share a screen and state (they differ in
 * tab, overlay and so on): extra parameters narrow the choice, and a record with no parameters
 * beyond the requested ones wins over records that need more.
 */
export function selectState(states: StateEntry[], request: StateRequest): StateEntry {
  const onScreen = states.filter((entry) => entry.screen === request.screen);
  if (onScreen.length === 0) {
    throw new SelectionError(
      `unknown screen "${request.screen}"; screens: ${distinct(states.map((e) => e.screen))}`,
    );
  }
  const ofState = onScreen.filter((entry) => entry.state === request.state);
  if (ofState.length === 0) {
    throw new SelectionError(
      `no state "${request.state}" for ${request.screen}; states: ${distinct(onScreen.map((e) => e.state))}`,
    );
  }
  const candidates = ofState.filter((entry) => matches(entry, request.params));
  const wanted = Object.keys(request.params).length;
  const exact = candidates.filter((entry) => Object.keys(entryParams(entry)).length === wanted);
  const picked = exact.length > 0 ? exact : candidates;
  if (picked.length === 1 && picked[0]) return picked[0];
  const pool = picked.length === 0 ? ofState : picked;
  throw new SelectionError(
    `${picked.length === 0 ? "no record matches the parameters" : "ambiguous request"}; pass more parameters to choose one of:\n${pool.map(describe).join("\n")}`,
  );
}

export function selectByName(states: StateEntry[], name: string): StateEntry {
  const found = states.find((entry) => entry.name === name);
  if (!found) throw new SelectionError(`unknown state name "${name}"`);
  return found;
}

/** The record a command line asks for: by state name, or by screen, state and extra parameters. */
export function resolveEntry(states: StateEntry[], args: ScreenshotArgs): StateEntry {
  if (args.name) return selectByName(states, args.name);
  return selectState(states, {
    screen: args.screen ?? "",
    state: args.state ?? "",
    params: args.params,
  });
}
