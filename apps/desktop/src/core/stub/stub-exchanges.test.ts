import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubExchanges, exchangesPreset } from "./stub-exchanges";

const of = (query: string) => parseDevParams(query);

describe("the stand-in exchanges (E02)", () => {
  it("lists the six connected exchanges of the reference, OKX not responding", async () => {
    const list = await createStubExchanges(of("?screen=exchanges&state=normal")).list();
    expect(list.walletCount).toBe(112);
    expect(list.rows.map((row) => row.exchange)).toEqual([
      "binance",
      "bybit",
      "kucoin",
      "gate",
      "mexc",
      "okx",
    ]);
    const okx = list.rows.find((row) => row.exchange === "okx");
    expect(okx).toMatchObject({ status: "down", accounts: 5, withAddress: 18 });
    expect(okx?.usd).toEqual({ raw: "2210000", decimals: 2 });
  });

  it("offers a fictional own exchange only with `adapter=acme` (E09b), none in a reference state", async () => {
    expect(
      (await createStubExchanges(of("?screen=exchanges&state=normal")).list()).adapters,
    ).toEqual([]);
    const list = await createStubExchanges(
      of("?screen=exchanges&state=normal&adapter=acme"),
    ).list();
    expect(list.adapters).toEqual([
      { exchange: "adapter:acme-ex", name: "Acme Exchange", enabled: true },
    ]);
    expect(list.rows.some((row) => row.exchange === "adapter:acme-ex")).toBe(false);
  });

  it("has nothing connected in the empty state and refuses in the error state", async () => {
    expect((await createStubExchanges(of("?state=empty")).list()).rows).toEqual([]);
    await expect(createStubExchanges(of("?state=error")).list()).rejects.toBeDefined();
  });

  it("connects, forgets and disconnects in memory", async () => {
    const stub = createStubExchanges(of("?screen=exchanges&state=normal"));
    const connected = await stub.connect({
      exchange: "bingx",
      label: "Main",
      apiKey: "fictional-key",
      // check:secrets-allow: a fictional connect request
      apiSecret: "fictional-secret",
      passphrase: null,
    });
    expect(connected.rights).toEqual({ read: true, spot: true, withdraw: false });
    const bingx = (await stub.list()).rows.find((row) => row.exchange === "bingx");
    expect(bingx).toMatchObject({ accounts: 1, status: "ok" });
    await stub.forget(connected.id);
    expect((await stub.list()).rows.some((row) => row.exchange === "bingx")).toBe(false);
    await stub.disconnect("binance");
    expect((await stub.list()).rows.some((row) => row.exchange === "binance")).toBe(false);
  });

  it.each([
    ["connect", { connect: { exchange: "bingx", step: "form" } }],
    ["connect-pass", { connect: { exchange: "okx", step: "form" } }],
    ["connect-checking", { connect: { exchange: "bingx", step: "checking" } }],
    ["connect-ok", { connect: { exchange: "bingx", step: "ok" } }],
    ["connect-withdraw", { connect: { exchange: "bingx", step: "withdraw" } }],
    ["connect-error", { connect: { exchange: "bingx", step: "error" } }],
    ["ex-menu", { menu: "binance" }],
    ["disconnect", { disconnect: "binance" }],
  ])("opens %s on the exchange of the reference", (overlay, preset) => {
    expect(exchangesPreset(of(`?screen=exchanges&state=normal&overlay=${overlay}`))).toMatchObject(
      preset,
    );
  });

  it("fills the reference fields and gives the withdraw state a key that may withdraw", () => {
    const withdraw = exchangesPreset(of("?screen=exchanges&overlay=connect-withdraw"))?.connect;
    expect(withdraw?.form.apiKey).toBe("mx0vGLd5…p7Qa");
    expect(withdraw?.rights).toEqual({ read: true, spot: true, withdraw: true });
    const ok = exchangesPreset(of("?screen=exchanges&overlay=connect-ok"))?.connect;
    expect(ok?.rights.withdraw).toBe(false);
  });

  it("has no preset outside the exchanges screen or for the export", () => {
    expect(exchangesPreset(of("?screen=wallets&overlay=connect"))).toBeUndefined();
    expect(exchangesPreset(of("?screen=exchanges&overlay=exchange-export"))).toEqual({});
  });
});
