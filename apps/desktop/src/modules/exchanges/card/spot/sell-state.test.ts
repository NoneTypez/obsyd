import { describe, expect, it } from "vitest";
import type { SalePreview } from "../../../../core/spot-service";
import { demoPreview, demoSpot } from "../../../../core/stub/exchange-spot-demo";
import {
  doneCount,
  failedOrders,
  halfOf,
  itemsOf,
  queued,
  retryPreview,
  runKind,
  saleRequestOf,
  statusesOf,
} from "./sell-state";

const preview: SalePreview = demoPreview();

describe("the sale (E07)", () => {
  it("starts with the chosen assets in the order of the rows, a reference part kept", () => {
    const items = itemsOf(demoSpot(), ["JUP", "ARB"], { JUP: "2500" });
    expect(items.map((i) => [i.asset, i.mode, i.quantity])).toEqual([
      ["ARB", "all", "2060.1"],
      ["JUP", "part", "2500"],
    ]);
    expect(halfOf({ raw: "5000", decimals: 0 })).toBe("2500");
    expect(halfOf({ raw: "37", decimals: 1 })).toBe("1.85");
  });

  it("asks for a quantity only with a part", () => {
    const items = itemsOf(demoSpot(), ["ARB", "JUP"], { JUP: "2500" });
    expect(saleRequestOf("binance", items)).toEqual({
      exchange: "binance",
      items: [
        { asset: "ARB", mode: "all", quantity: null },
        { asset: "JUP", mode: "part", quantity: "2500" },
      ],
    });
    const blank = items.map((i) => (i.asset === "JUP" ? { ...i, quantity: "" } : i));
    expect(saleRequestOf("binance", blank)).toBeNull();
  });

  it("follows the run to its end, partial when an asset failed", () => {
    const start = queued(preview);
    expect(runKind(start, null)).toBe("progress");
    const going = statusesOf(preview, ["sold", "sold", "selling", "queued", "queued"]);
    expect([doneCount(going), runKind(going, null)]).toEqual([2, "progress"]);
    const partial = statusesOf(preview, ["sold", "sold", "sold", "failed", "sold"]);
    expect([runKind(partial, null), failedOrders(partial, null)]).toEqual(["partial", 1]);
    expect(runKind(statusesOf(preview, ["sold", "sold", "sold", "sold", "sold"]), null)).toBe(
      "done",
    );
  });

  it("retries the failed assets with their orders and proceeds", () => {
    const partial = statusesOf(preview, ["sold", "sold", "sold", "failed", "sold"]);
    const retry = retryPreview(preview, partial, 1);
    expect(retry.rows.map((r) => r.asset)).toEqual(["JUP"]);
    expect(retry.orders).toBe(1);
    expect(retry.net).toEqual({ raw: String(215000 - 215), decimals: 2 });
  });
});
