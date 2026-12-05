import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExportService } from "../../../core/export-service";
import { createStubExport } from "../../../core/stub/stub-export";
import { fakeSettings, openSettings } from "../testing";

function openData(exp: ExportService = createStubExport("normal"), lang: "en" | "ru" = "en") {
  return openSettings("/settings/data", fakeSettings(), lang, { export: exp });
}

const ticked = async () => {
  const dialog = await screen.findByRole("dialog", { name: "Export data" });
  const list = await within(dialog).findByRole("list", { name: "Data sets" });
  return within(list)
    .getAllByRole("checkbox")
    .filter((box) => (box as HTMLInputElement).checked).length;
};

describe("the Data tab of the settings (ST-10, O02)", () => {
  it("lists the seventeen data sets with what they hold, their rows and secret columns", async () => {
    openData();
    const table = await screen.findByRole("table", { name: "Data sets" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(17);
    expect(rows[0]).toHaveTextContent(
      "WalletsAddresses, networks, balances and, if you choose, private keys.141 column",
    );
    expect(rows[1]).toHaveTextContent("Profiles");
    expect(rows[1]).toHaveTextContent("3 columns");
    expect(rows[3]).toHaveTextContent("Transaction history");
    expect(rows[3]).toHaveTextContent("3,204");
    expect(rows[3]).toHaveTextContent("None");
  });

  it("opens the export dialog with nothing chosen from «Choose data…»", async () => {
    openData();
    fireEvent.click(await screen.findByRole("button", { name: "Choose data…" }));
    expect(await ticked()).toBe(0);
    expect(screen.getByText("Nothing chosen yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
  });

  it("opens it with all seventeen sets ticked from «Export everything»", async () => {
    openData();
    fireEvent.click(await screen.findByRole("button", { name: "Export everything" }));
    expect(await ticked()).toBe(17);
    expect(await screen.findByText(/The system window will ask for a folder/)).toBeInTheDocument();
  });

  it("shows the error card with a retry when the core cannot list the sets", async () => {
    const failing = { ...createStubExport("normal"), sets: () => Promise.reject(new Error("no")) };
    openData(failing);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Data sets" })).toBeNull();
  });

  it("speaks Russian with the plural of the columns", async () => {
    openData(createStubExport("normal", "ru"), "ru");
    const table = await screen.findByRole("table", { name: "Наборы данных" });
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("1 столбец");
  });
});
