import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { cardPreset } from "./stub-exchange-card";
import { createStubExchanges } from "./stub-exchanges";

const of = (query: string) => parseDevParams(query);
const SUB = {
  exchange: "binance",
  label: " Farm 043 deposit ",
  uid: "48211502",
  apiKey: "fictional-sub-key",
  // check:secrets-allow: a fictional sub-account request
  apiSecret: "fictional-secret",
  passphrase: null,
};

describe("the stand-in exchange card (E03)", () => {
  it("opens the reference overlays on their targets and sorts like the reference", () => {
    expect(cardPreset(of("?screen=exchanges"))).toBeUndefined();
    expect(cardPreset(of("?screen=exchange&state=normal"))).toEqual({ exchange: "binance" });
    expect(
      cardPreset(of("?screen=exchange&state=normal&overlay=acc-remove&target=a1&ex=okx")),
    ).toEqual({ exchange: "okx", overlay: "acc-remove", target: "a1" });
    expect(cardPreset(of("?screen=exchange&state=long&sort=asc&by=usd"))).toEqual({
      exchange: "binance",
      sort: { id: "usd", desc: false },
    });
  });

  it("shows the reference accounts below the summary of the reference exchange", async () => {
    const stub = createStubExchanges(of("?screen=exchange&state=loading"));
    const binance = (await stub.list()).rows.find((row) => row.exchange === "binance");
    expect(binance).toMatchObject({ status: "ok", accounts: 7, withAddress: 41 });
    const card = await createStubExchanges(of("?screen=exchange&state=normal")).card("binance");
    expect(card.map((a) => a.label)[0]).toBe("Main account");
    expect(card).toHaveLength(7);
    const empty = await createStubExchanges(of("?screen=exchange&state=empty")).card("binance");
    expect(empty.map((a) => a.kind)).toEqual(["main"]);
    await expect(
      createStubExchanges(of("?screen=exchange&state=error")).card("binance"),
    ).rejects.toBeDefined();
    await expect(
      createStubExchanges(of("?screen=exchange&state=normal")).card("bingx"),
    ).rejects.toBe("UnknownAccount");
  });

  it("adds a sub-account once per UID and removes it", async () => {
    const stub = createStubExchanges(of("?screen=exchange&state=normal"));
    const added = await stub.addSub(SUB);
    let card = await stub.card("binance");
    expect(card.at(-1)).toMatchObject({ id: added.id, kind: "sub", label: "Farm 043 deposit" });
    await expect(stub.addSub(SUB)).rejects.toBe("UidTaken");
    await stub.forget("a1");
    await stub.forget(added.id);
    card = await stub.card("binance");
    expect(card.map((a) => a.id)).not.toContain("a1");
    expect(card).toHaveLength(6);
  });

  it("starts the card of an exchange connected here with its main account alone", async () => {
    const stub = createStubExchanges(of("?screen=exchanges&state=normal"));
    await stub.connect({ ...SUB, exchange: "bingx", label: "Main" });
    const card = await stub.card("bingx");
    expect(card).toMatchObject([{ kind: "main", label: "Main", uid: null }]);
  });
});
