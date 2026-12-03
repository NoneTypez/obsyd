import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { demoSourceDetails } from "../../../core/stub/settings-sources-demo";
import { fakeSettings, openSettings } from "../testing";

const rowOf = (name: string) => {
  const row = screen.getAllByRole("row").find((r) => within(r).queryByText(name));
  if (!row) throw new Error(`no row ${name}`);
  return within(row);
};

describe("the data sources tab (ST-03)", () => {
  it("groups the sources and shows each one's state, reply, last answer and requests a minute", async () => {
    openSettings("/settings/sources", fakeSettings());
    await screen.findByRole("table");
    expect(screen.getAllByText("5 of 6 responding")).toHaveLength(2);
    const eth = rowOf("Ethereum");
    expect(eth.getByText("Responding")).toBeVisible();
    expect(eth.getByText("96 ms")).toBeVisible();
    expect(eth.getByText("41 of 300")).toBeVisible();
    const sui = rowOf("Sui");
    expect(sui.getByText("Not responding")).toBeVisible();
    expect(sui.getByText("Rate limit reached (429)")).toBeVisible();
    expect(rowOf("OKX").getByText("Signature rejected, check the API key")).toBeVisible();
    expect(rowOf("BingX").getByText("Not checked")).toBeVisible();
    expect(rowOf("Exchange rates").getByText("6 of 60")).toBeVisible();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says since when the data is when nothing answers", async () => {
    const settings = fakeSettings({ details: vi.fn(async () => demoSourceDetails(true)) });
    openSettings("/settings/sources", settings);
    await screen.findByRole("table");
    expect(screen.getByRole("status")).toHaveTextContent("Last data from");
    expect(rowOf("Ethereum").getByText("No network")).toBeVisible();
  });

  it("asks every source again on «Check all» and reads the tab again", async () => {
    const settings = fakeSettings();
    const check = vi.fn(async () => null);
    openSettings("/settings/sources", settings, "en", {
      net: { status: vi.fn(), onChange: () => () => undefined, check },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Check all" }));
    await waitFor(() => expect(settings.details).toHaveBeenCalledTimes(2));
    expect(check).toHaveBeenCalledOnce();
  });
});
