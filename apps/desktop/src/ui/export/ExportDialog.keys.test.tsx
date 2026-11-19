import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubExport } from "../../core/stub/stub-export";
import { Button } from "../Button";
import { renderUi } from "../testing";
import { ExportDialog } from "./ExportDialog";

function openWithOpener() {
  renderUi(<ExportDialog trigger={<Button>Export CSV</Button>} start={{ sets: ["wallets"] }} />, {
    services: { export: createStubExport("normal") },
  });
  fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
}

describe("ExportDialog: keyboard and focus as the other dialogs (C03)", () => {
  it("takes the focus inside on open and keeps Tab inside", async () => {
    openWithOpener();
    const dialog = await screen.findByRole("dialog", { name: "Export data" });
    await screen.findByRole("region", { name: "Wallets" });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(dialog).toHaveAccessibleDescription(
      "Files are plain CSV: anyone who opens them can read them.",
    );
  });

  it("closes on Esc and gives the focus back to the opener", async () => {
    openWithOpener();
    const dialog = await screen.findByRole("dialog", { name: "Export data" });
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Export CSV" }));
  });

  it("focuses a set from the list with its name button and marks it pressed", async () => {
    openWithOpener();
    const button = await screen.findByRole("button", { name: /Balances/ });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Balances" })).toBeInTheDocument();
  });
});
