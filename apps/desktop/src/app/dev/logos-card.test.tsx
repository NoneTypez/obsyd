import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { dev, open } from "./dev-test-utils";

describe("the Logos card of the components playground (C07)", () => {
  it("shows every network, exchange and token logo, named, at both sizes", async () => {
    open("/dev/components", dev("kit"));
    const card = await screen.findByRole("region", { name: "Logos" }, { timeout: 5000 });
    for (const name of ["Ethereum", "Bitcoin", "Binance", "OKX", "MEXC", "BingX", "HTX", "USDC"]) {
      expect(within(card).getAllByRole("img", { name })).toHaveLength(2);
    }
    expect(within(card).getAllByRole("img")).toHaveLength(30);
  });
});
