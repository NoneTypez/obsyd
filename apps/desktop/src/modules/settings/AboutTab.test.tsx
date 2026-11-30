import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeSettings, openSettings } from "./testing";

describe("the about tab (ST-09)", () => {
  it("shows the marks, the version of the build and the licenses", async () => {
    openSettings("/settings/about", fakeSettings());
    expect(await screen.findByText("0.1.0")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "OBSYD" })).toBeVisible();
    expect(screen.getByText("Version")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Licenses and attributions" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "ManropeInterface fontSIL OFL 1.1",
      "JetBrains MonoFont for numbers, addresses and codeSIL OFL 1.1",
      "@web3icons/coreLogos of networks and exchangesMIT",
      "MEXC, BingX, HTXLetter monograms instead of logos",
    ]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Licenses of the individual network and exchange marks have not been checked yet.",
    );
  });

  it("leaves the version empty while the core is asked and when it fails", async () => {
    openSettings(
      "/settings/about",
      fakeSettings({ about: vi.fn(() => Promise.reject(new Error())) }),
    );
    expect(await screen.findByText("Version")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
