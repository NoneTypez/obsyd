// The manifest of an own exchange adapter (E09, ADR 0091): the `exchange` block and what an adapter may request.
import { describe, expect, it } from "vitest";
import { checkManifest } from "./manifest.ts";

const FILES = new Set(["manifest.json", "src/index.ts"]);

const SIGNING = {
  algorithm: "hmac-sha256",
  encoding: "hex",
  timestamp: { unit: "ms", in: "header:X-TS" },
  apiKey: "header:X-KEY",
  signature: "header:X-SIGN",
  prehash: ["timestamp", "method", "path", "query"],
  separator: "",
};

const ADAPTER = {
  id: "acme-ex",
  version: "0.1.0",
  description: "Key check and balances of the fictional Acme exchange",
  entry: "src/index.ts",
  kind: "adapter",
  sdk: 1,
  requests: ["network", "exchange"],
  hosts: ["api.acme.example"],
  exchange: {
    name: "Acme",
    reads: [
      { method: "GET", path: "/api/v1/key" },
      { method: "GET", path: "/api/v1/balance" },
    ],
    signing: SIGNING,
  },
};

function problems(value: unknown): [string | undefined, string | undefined][] {
  return checkManifest(value, FILES).problems.map((problem) => [problem.field, problem.rule]);
}

function withExchange(change: Record<string, unknown>): unknown {
  return { ...ADAPTER, exchange: { ...ADAPTER.exchange, ...change } };
}

function withSigning(change: Record<string, unknown>): unknown {
  return withExchange({ signing: { ...SIGNING, ...change } });
}

describe("the manifest of an exchange adapter", () => {
  it("accepts an adapter with its exchange block", () => {
    expect(checkManifest(ADAPTER, FILES)).toEqual({ manifest: ADAPTER, problems: [] });
    const { separator, ...noSeparator } = SIGNING;
    expect(problems(withExchange({ signing: noSeparator }))).toEqual([]);
  });

  it("needs the block with an adapter and refuses it with a task", () => {
    const { exchange, ...bare } = ADAPTER;
    expect(problems(bare)).toEqual([["exchange", "missing"]]);
    const task = { ...ADAPTER, kind: "task" };
    expect(problems(task)).toEqual([["exchange", "invalid"]]);
  });

  it("asks for network and exchange only, and exactly one host", () => {
    expect(problems({ ...ADAPTER, requests: ["network"] })).toEqual([["requests", "invalid"]]);
    const signing = { ...ADAPTER, requests: ["network", "exchange", "signing"] };
    expect(problems(signing)).toEqual([["requests", "invalid"]]);
    const two = { ...ADAPTER, hosts: ["api.acme.example", "www.acme.example"] };
    expect(problems(two)).toEqual([["hosts", "invalid"]]);
    expect(problems({ ...ADAPTER, hosts: ["*.acme.example"] })).toEqual([["hosts", "invalid"]]);
    const steps = { ...ADAPTER, steps: ["check"] };
    expect(problems(steps)).toEqual([["steps", "invalid"]]);
  });

  it("lists GET reads by an exact path", () => {
    const bad = [
      [],
      [{ method: "POST", path: "/api/v1/key" }],
      [{ method: "GET", path: "api/v1/key" }],
      [{ method: "GET", path: "/api/../key" }],
      [{ method: "GET", path: "/api/v1/key?x=1" }],
      [{ method: "GET", path: "/a", extra: 1 }],
      [
        { method: "GET", path: "/a" },
        { method: "GET", path: "/a" },
      ],
    ];
    for (const reads of bad) {
      expect(problems(withExchange({ reads })), JSON.stringify(reads)).toEqual([
        ["exchange", "invalid"],
      ]);
    }
  });

  it("describes the signing in words the core knows", () => {
    const bad: Record<string, unknown>[] = [
      { algorithm: "md5" },
      { encoding: "base32" },
      { timestamp: { unit: "ns", in: "header:X-TS" } },
      { timestamp: { unit: "ms", in: "body:ts" } },
      { apiKey: "header:X KEY" },
      { signature: "header:X-TS" },
      { prehash: [] },
      { prehash: ["timestamp", "timestamp"] },
      { prehash: ["secret"] },
      { separator: "\n" },
      { separator: "123456789" },
      { passphrase: "header:X-PASS" },
    ];
    for (const change of bad) {
      expect(problems(withSigning(change)), JSON.stringify(change)).toEqual([
        ["exchange", "invalid"],
      ]);
    }
  });

  it("names the exchange in 1 to 32 characters and takes no other field", () => {
    expect(problems(withExchange({ name: "" }))).toEqual([["exchange", "invalid"]]);
    expect(problems(withExchange({ name: "x".repeat(33) }))).toEqual([["exchange", "invalid"]]);
    expect(problems(withExchange({ orders: [] }))).toEqual([["exchange", "invalid"]]);
  });
});
