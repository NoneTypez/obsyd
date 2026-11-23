import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { DEMO_CSV, DEMO_PULL, DEMO_SHARED_WITH, demoAddresses } from "./exchange-addresses-demo";

interface PrototypeAddress {
  id: string;
  wallet: string;
  chain: string;
  acc: string;
  addr: string;
  memo: string;
  src: string;
}
interface PrototypeData {
  exAddr: { normal: PrototypeAddress[]; many: PrototypeAddress[]; long: PrototypeAddress[] };
  exCsv: {
    file: string;
    lines: number;
    accepted: number;
    rejected: { line: number; reason: string }[];
  };
  exPull: { done: number; total: number; found: number };
  exSharedWith: string;
}

// The prototype builds its demo addresses itself (data.js); the stub must give the very same rows.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const asPrototype = (kind: "normal" | "many" | "long") =>
  demoAddresses(kind).rows.map((r) => ({
    id: r.id,
    wallet: r.wallet,
    chain: r.chain,
    acc: r.accountId,
    addr: r.address ?? "",
    memo: r.memo ?? "",
    src: r.source ?? "",
  }));

describe("the reference deposit addresses of an exchange (E05)", () => {
  it("are the prototype's own, in every state", () => {
    const data = prototypeData();
    expect(asPrototype("normal")).toEqual(data.exAddr.normal);
    expect(asPrototype("many")).toEqual(data.exAddr.many);
    expect(asPrototype("long")).toEqual(data.exAddr.long);
  });

  it("import, pull and the owner of a taken address are the prototype's", () => {
    const data = prototypeData();
    expect({ ...DEMO_CSV, rejected: DEMO_CSV.refused }).toMatchObject({
      file: data.exCsv.file,
      lines: data.exCsv.lines,
      accepted: data.exCsv.accepted,
      rejected: data.exCsv.rejected,
    });
    expect(DEMO_PULL).toEqual(data.exPull);
    expect(DEMO_SHARED_WITH).toBe(data.exSharedWith);
  });
});
