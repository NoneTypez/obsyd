import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoSettingsProxies } from "./settings-proxies-demo";

interface ProtoProxy {
  id: string;
  scheme: string;
  host: string;
  port: number;
  status: string;
  ms: number;
  used: number;
}

function prototypeList(): Record<"normal" | "long" | "many", ProtoProxy[]> {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: { proxyList: never } } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const list = context.window.OBSYD?.data.proxyList;
  if (!list) throw new Error("no prototype data");
  return list;
}

describe("the reference's proxies of the settings (S03)", () => {
  const proto = prototypeList();

  it("are the prototype's lists with their checks and profile counts", () => {
    for (const size of ["normal", "long", "many"] as const) {
      const ours = demoSettingsProxies(size);
      expect(
        ours.map((p) => [p.id, p.scheme, p.host, p.port, p.state, p.replyMs, p.users]),
      ).toEqual(
        proto[size].map((p) => [
          p.id,
          p.scheme,
          p.host,
          p.port,
          p.status,
          p.status === "ok" ? p.ms : null,
          p.used,
        ]),
      );
    }
  });
});
