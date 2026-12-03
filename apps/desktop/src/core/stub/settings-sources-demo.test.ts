import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { DEMO_SOURCE_KEY, demoNetworkSources, demoSourceDetails } from "./settings-sources-demo";

interface ProtoNet {
  id: string;
  name: string;
  mode: string;
  rpc: string;
  service: string;
  keySet: boolean;
  status: string;
  ms: number;
  own: boolean;
  chainId?: number;
}
interface ProtoSource {
  name: string;
  status: string;
  ms: number;
  used: number;
  limit: number;
  reason: string;
}
interface PrototypeData {
  networkSettings: { normal: ProtoNet[]; long: ProtoNet[]; revealSample: string };
  sourceStatus: { networks: ProtoSource[]; exchanges: ProtoSource[]; rates: ProtoSource };
}

function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("no prototype data");
  return data;
}

describe("the reference's networks and data sources (S02)", () => {
  const proto = prototypeData();

  it("lists the networks of the prototype with their mode, address, service and key", () => {
    for (const size of ["normal", "long"] as const) {
      const ours = demoNetworkSources(size);
      expect(
        ours.map((n) => [n.name, n.mode, n.rpcUrl, n.service, n.keySet, n.ownChainId]),
      ).toEqual(
        proto.networkSettings[size].map((n) => [
          n.name,
          n.mode,
          n.mode === "custom" ? n.rpc : null,
          n.service === "" ? null : n.service,
          n.keySet,
          n.own ? (n.chainId ?? null) : null,
        ]),
      );
    }
    expect(DEMO_SOURCE_KEY).toBe(proto.networkSettings.revealSample);
  });

  it("gives the sources of the prototype with their replies, limits and reasons", () => {
    const ours = demoSourceDetails(false);
    const row = (s: ProtoSource) => [
      s.name,
      s.status === "ok",
      s.status === "ok" ? s.ms : null,
      s.status === "off" ? null : s.used,
      s.status === "off" ? null : s.limit,
      s.reason ? s.reason : null,
    ];
    const mine = (s: (typeof ours.networks)[number]) => [
      s.name,
      s.up,
      s.replyMs,
      s.used,
      s.limit,
      s.reason,
    ];
    expect(ours.networks.map(mine)).toEqual(proto.sourceStatus.networks.map(row));
    expect(ours.exchanges.map(mine)).toEqual(proto.sourceStatus.exchanges.map(row));
    expect(ours.rates.map(mine)).toEqual([row({ ...proto.sourceStatus.rates, name: "DefiLlama" })]);
  });
});
