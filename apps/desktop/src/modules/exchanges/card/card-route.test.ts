import { describe, expect, it } from "vitest";
import { exportSetOf } from "./card-route";

describe("the export of an exchange card (O02)", () => {
  it("ticks the set of the open tab; spot has none of its own and falls back to the accounts", () => {
    expect(exportSetOf("accounts")).toBe("exchanges");
    expect(exportSetOf("balances")).toBe("exchange_balances");
    expect(exportSetOf("addresses")).toBe("exchange_addresses");
    expect(exportSetOf("spot")).toBe("exchanges");
  });
});
