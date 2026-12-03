import { describe, expect, it } from "vitest";
import { createStubDashboard } from "./stub-dashboard";

describe("the stub dashboard layout", () => {
  it("keeps nothing at first, then the saved layout until a reset", async () => {
    const stub = createStubDashboard();
    expect(await stub.layout()).toBeNull();
    const items = [{ id: "balance", x: 0, y: 0, w: 8, h: 3 }];
    await stub.saveLayout(items);
    items[0] = { id: "top", x: 0, y: 0, w: 3, h: 3 };
    expect(await stub.layout()).toEqual([{ id: "balance", x: 0, y: 0, w: 8, h: 3 }]);
    await stub.resetLayout();
    expect(await stub.layout()).toBeNull();
  });
});
