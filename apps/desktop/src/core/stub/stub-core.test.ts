import { describe, expect, it } from "vitest";
import { createStubCore } from "./stub-core";

describe("createStubCore", () => {
  it("offers the dev service built from the URL query", () => {
    const services = createStubCore("?screen=unlock&state=error&lang=ru");
    expect(services.dev).toMatchObject({ screen: "unlock", state: "error", lang: "ru" });
  });

  it("offers the demo export of the reference state", async () => {
    const sets = await createStubCore("?screen=wallets&state=many&overlay=export").export.sets();
    expect(sets.find((info) => info.set === "wallets")?.rows).toBe(1200);
  });

  it("offers the demo wallets and the way the reference state opens them (W01)", async () => {
    const services = createStubCore("?screen=wallets&state=pool");
    expect(await services.wallets.list()).toHaveLength(14);
    expect(services.dev.wallets).toEqual({ owner: "pool", selected: ["w8", "w9", "w10"] });
  });

  describe("shell status", () => {
    it("shows two active runs and three log errors", () => {
      expect(createStubCore("?screen=kit&state=normal").shell).toMatchObject({
        runsActive: 2,
        logErrors: 3,
      });
    });
  });

  describe("data sources (X02)", () => {
    const status = (search: string) => createStubCore(search).net.status();

    it("answers with every demo source of the reference by default", async () => {
      const net = await status("?screen=kit&state=normal");
      expect(net.connection).toBe("ok");
      expect(net.networks).toHaveLength(6);
      expect(net.exchanges).toHaveLength(6);
      expect([...net.networks, ...net.exchanges].every((source) => source.up)).toBe(true);
    });

    it("leaves Sui and OKX silent since 21:31 in the partial state", async () => {
      const net = await status("?screen=kit&state=normal&net=partial");
      expect(net.connection).toBe("partial");
      const down = [...net.networks, ...net.exchanges].filter((source) => !source.up);
      expect(down.map((source) => [source.name, source.lastOk])).toEqual([
        ["Sui", "2026-11-13T21:31:00"],
        ["OKX", "2026-11-13T21:31:00"],
      ]);
    });

    it("has nothing answering since 20:58 when offline", async () => {
      for (const search of ["?screen=kit&state=offline", "?screen=kit&state=normal&net=off"]) {
        const net = await status(search);
        expect(net.connection).toBe("off");
        expect(net.lastOk).toBe("2026-11-13T20:58:00");
        expect(net.networks.some((source) => source.up)).toBe(false);
      }
    });

    it("ignores an unknown net value, and a check changes nothing", async () => {
      const core = createStubCore("?screen=kit&state=normal&net=weird");
      expect((await core.net.status()).connection).toBe("ok");
      expect(await core.net.check()).toBeNull();
    });
  });
});
