import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { cardPreset } from "./stub-exchange-card";
import { createStubExchanges } from "./stub-exchanges";

const of = (query: string) => parseDevParams(query);
const BALANCES = "?screen=exchange&tab=balances";

describe("the stand-in balances tab (E04)", () => {
  it("opens the tab the reference names and sorts its columns like the reference", () => {
    expect(cardPreset(of(`${BALANCES}&state=normal`))).toEqual({
      exchange: "binance",
      tab: "balances",
    });
    expect(cardPreset(of(`${BALANCES}&state=normal&sort=desc&by=free`))?.sort).toEqual({
      id: "free",
      desc: true,
    });
    expect(cardPreset(of(`${BALANCES}&state=many&sort=asc&by=sym`))?.sort).toEqual({
      id: "sym",
      desc: false,
    });
  });

  it("answers the accounts in every state of the tab and the balances by the state", async () => {
    const loading = createStubExchanges(of(`${BALANCES}&state=loading`));
    expect(await loading.card("binance")).toHaveLength(7);
    let settled = false;
    void loading.balances("a0").then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await expect(createStubExchanges(of(`${BALANCES}&state=error`)).balances("a0")).rejects.toBe(
      "Refused",
    );
    const empty = await createStubExchanges(of(`${BALANCES}&state=empty`)).balances("a0");
    expect(empty.rows).toEqual([]);
    const normal = await createStubExchanges(of(`${BALANCES}&state=normal`)).balances("a0");
    expect(normal.rows).toHaveLength(11);
    const many = await createStubExchanges(of(`${BALANCES}&state=many`)).balances("a0");
    expect(many.rows).toHaveLength(35);
  });

  it("refreshes without a change and names no silent exchange", async () => {
    const stub = createStubExchanges(of(`${BALANCES}&state=normal`));
    expect(await stub.refresh("binance")).toEqual({ written: 0, failed: [] });
  });
});
