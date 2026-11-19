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

  describe("shell status", () => {
    it("shows two active runs, three log errors and a working connection by default", () => {
      expect(createStubCore("?screen=kit&state=normal").shell).toMatchObject({
        runsActive: 2,
        logErrors: 3,
        connection: "ok",
      });
    });

    it("offers the demo data sources of the reference for the connection popover (C04)", () => {
      const sources = createStubCore("?screen=kit&state=normal").shell.sources;
      expect(sources?.networks).toHaveLength(6);
      expect(sources?.exchanges).toHaveLength(6);
      expect(sources?.down).toEqual(["Sui", "OKX"]);
    });

    it("takes the connection from the net parameter", () => {
      expect(createStubCore("?screen=kit&state=normal&net=partial").shell.connection).toBe(
        "partial",
      );
      expect(createStubCore("?screen=kit&state=normal&net=off").shell.connection).toBe("off");
    });

    it("is not connected in the offline state", () => {
      expect(createStubCore("?screen=kit&state=offline").shell.connection).toBe("off");
    });

    it("ignores an unknown net value", () => {
      expect(createStubCore("?screen=kit&state=normal&net=weird").shell.connection).toBe("ok");
    });
  });
});
