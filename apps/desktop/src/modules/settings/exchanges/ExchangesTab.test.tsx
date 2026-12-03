import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExchangesService } from "../../../core/exchanges-service";
import { parseDevParams } from "../../../core/stub/dev-params";
import { createStubExchanges } from "../../../core/stub/stub-exchanges";
import { fakeSettings, openSettings } from "../testing";

const exchanges = (adapter?: string): ExchangesService =>
  createStubExchanges(parseDevParams(`?screen=settings${adapter ? `&adapter=${adapter}` : ""}`));

describe("the exchanges tab (ST-04)", () => {
  it("shows the connected exchanges and leads to the exchanges section", async () => {
    const router = openSettings("/settings/exchanges", fakeSettings(), "en", {
      exchanges: exchanges(),
    });
    expect(await screen.findByText("6 of 8 connected")).toBeVisible();
    expect(screen.getByText("Exchange connections")).toBeVisible();
    expect(screen.getAllByRole("presentation").length).toBeGreaterThanOrEqual(4);
    fireEvent.click(screen.getByRole("button", { name: "Open Exchanges" }));
    expect(router.state.location.pathname).toBe("/exchanges");
  });

  it("counts an own exchange of an enabled adapter among those that can connect", async () => {
    openSettings("/settings/exchanges", fakeSettings(), "en", { exchanges: exchanges("acme") });
    expect(await screen.findByText("6 of 9 connected")).toBeVisible();
  });
});
