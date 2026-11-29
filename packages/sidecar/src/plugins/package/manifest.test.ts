// The manifest rules of a plugin package (PL06, ADR 0080 p. 4, ADR 0081): every field, unknown fields refused.
import { describe, expect, it } from "vitest";
import { checkManifest } from "./manifest.ts";

const FILES = new Set(["manifest.json", "src/index.ts", "src/main.mjs", "data.json"]);

const GOOD = {
  id: "example-drop",
  name: "Example Drop",
  version: "1.2.0",
  description: "Claims the fictional Example Drop",
  entry: "src/index.ts",
  kind: "task",
  sdk: 1,
  requests: ["network", "signing"],
  hosts: ["api.example.org", "*.example.net"],
  contracts: { "evm:1": ["0x000000000000000000000000000000000000e0a1"] },
  steps: ["eligibility", "claim"],
};

function fieldsOf(value: unknown): string[] {
  return checkManifest(value, FILES).problems.map((problem) => problem.field ?? "");
}

describe("checkManifest", () => {
  it("accepts a whole manifest and a minimal one", () => {
    expect(checkManifest(GOOD, FILES)).toEqual({ manifest: GOOD, problems: [] });
    const { name, hosts, contracts, steps, ...minimal } = { ...GOOD, requests: [] };
    expect(checkManifest(minimal, FILES).problems).toEqual([]);
  });

  it("refuses what is not an object", () => {
    for (const value of [null, [], "x", 1]) {
      expect(checkManifest(value, FILES).problems[0]?.code).toBe("manifest");
    }
  });

  it("names the rule a field broke: missing, unknown or invalid", () => {
    const { version, ...noVersion } = GOOD;
    const rules = (value: unknown) =>
      checkManifest(value, FILES).problems.map((problem) => [problem.field, problem.rule]);
    expect(rules(noVersion)).toEqual([["version", "missing"]]);
    expect(rules({ ...GOOD, author: "x" })).toEqual([["author", "unknown"]]);
    expect(rules({ ...GOOD, kind: "plugin" })).toEqual([["kind", "invalid"]]);
    expect(rules({ ...GOOD, requests: ["signing"] })).toEqual([["hosts", "invalid"]]);
    expect(checkManifest(null, FILES).problems[0]?.rule).toBeUndefined();
  });

  it("refuses an unknown field and a missing one", () => {
    expect(fieldsOf({ ...GOOD, author: "x" })).toEqual(["author"]);
    const { version, ...noVersion } = GOOD;
    expect(fieldsOf(noVersion)).toEqual(["version"]);
  });

  it.each([
    ["id", ""],
    ["id", "-start"],
    ["id", "Upper"],
    ["id", "a".repeat(65)],
    ["id", "under_score"],
    ["name", ""],
    ["name", "x".repeat(65)],
    ["version", "1.2"],
    ["version", "01.2.0"],
    ["version", "v1.2.0"],
    ["description", ""],
    ["description", "x".repeat(201)],
    ["entry", "../index.ts"],
    ["entry", "/src/index.ts"],
    ["entry", "src\\index.ts"],
    ["entry", "src/missing.ts"],
    ["entry", "data.json"],
    ["kind", "script"],
    ["sdk", 2],
    ["requests", ["network", "network"]],
    ["requests", ["files"]],
    ["requests", "network"],
    ["steps", ["Claim"]],
    ["steps", ["9claim"]],
    ["steps", ["a".repeat(33)]],
    ["steps", ["claim", "claim"]],
  ])("refuses %s = %j", (field, value) => {
    expect(fieldsOf({ ...GOOD, [field]: value })).toEqual([field]);
  });

  it("accepts every entry extension Node runs and SemVer with a pre-release", () => {
    expect(fieldsOf({ ...GOOD, entry: "src/main.mjs", version: "2.0.0-rc.1+build.5" })).toEqual([]);
  });

  it("takes an adapter only with its exchange block (E09)", () => {
    const fields = fieldsOf({ ...GOOD, kind: "adapter" });
    expect(fields).toContain("exchange");
    expect(fields).not.toContain("kind");
  });

  it("asks for hosts exactly when the plugin asks for the network", () => {
    const { hosts, ...noHosts } = GOOD;
    expect(fieldsOf(noHosts)).toEqual(["hosts"]);
    expect(fieldsOf({ ...GOOD, requests: ["signing"] })).toEqual(["hosts"]);
  });

  it("asks for hosts with the browser too: the only hosts its pages may go to (PL03)", () => {
    const { hosts, ...noHosts } = GOOD;
    expect(fieldsOf({ ...GOOD, requests: ["browser"] })).toEqual([]);
    expect(fieldsOf({ ...noHosts, requests: ["browser"] })).toEqual(["hosts"]);
  });

  it.each([
    "*",
    "*.org",
    "https://api.example.org",
    "api.example.org:443",
    "api.example.org/path",
    "API.example.org",
    "localhost",
    "127.0.0.1",
    "a..example.org",
    "-a.example.org",
  ])("refuses the host %s", (host) => {
    expect(fieldsOf({ ...GOOD, hosts: [host] })).toEqual(["hosts"]);
  });

  it("refuses an empty or repeated host list", () => {
    expect(fieldsOf({ ...GOOD, hosts: [] })).toEqual(["hosts"]);
    expect(fieldsOf({ ...GOOD, hosts: ["api.example.org", "api.example.org"] })).toEqual(["hosts"]);
  });

  it.each([
    { "evm:0": ["0x000000000000000000000000000000000000e0a1"] },
    { "evm:9007199254740992": ["0x000000000000000000000000000000000000e0a1"] },
    { "solana:1": ["0x000000000000000000000000000000000000e0a1"] },
    { "evm:1": [] },
    { "evm:1": ["0x00000000000000000000000000000000e0a1"] },
    { "evm:1": ["0x000000000000000000000000000000000000E0a1"] },
    {
      "evm:1": [
        "0x000000000000000000000000000000000000e0a1",
        "0x000000000000000000000000000000000000E0A1",
      ],
    },
  ])("refuses the contracts %j", (contracts) => {
    expect(fieldsOf({ ...GOOD, contracts })).toEqual(["contracts"]);
  });

  it("accepts a contract written in EIP-55", () => {
    const contracts = { "evm:8453": ["0x52908400098527886E0F7030069857D2E4169EE7"] };
    expect(fieldsOf({ ...GOOD, contracts })).toEqual([]);
  });
});
