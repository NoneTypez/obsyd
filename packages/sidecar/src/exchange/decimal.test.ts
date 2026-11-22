import { describe, expect, it } from "vitest";
import { RpcFailure } from "../rpc.ts";
import { add, decimal, subtract } from "./decimal.ts";

describe("exact decimal text", () => {
  it("normalizes without changing the value", () => {
    expect(decimal("0.00100000")).toBe("0.001");
    expect(decimal("007")).toBe("7");
    expect(decimal("0.0")).toBe("0");
    expect(decimal("1500.123456789012345678")).toBe("1500.123456789012345678");
  });

  it("refuses anything but decimal text", () => {
    for (const value of [0.5, "1e5", "-1", "", ".5", "1.", " 1", null]) {
      expect(() => decimal(value)).toThrow(RpcFailure);
    }
  });

  it("subtracts and adds every digit exactly", () => {
    expect(subtract("0.12445678", "0.001")).toBe("0.12345678");
    expect(subtract("1500.123456789012345678", "0")).toBe("1500.123456789012345678");
    expect(subtract("1", "1")).toBe("0");
    expect(add("0.1", "0.2")).toBe("0.3");
    expect(add("999999999999999999.999", "0.001")).toBe("1000000000000000000");
    expect(() => subtract("0.1", "0.2")).toThrow(RpcFailure);
  });
});
