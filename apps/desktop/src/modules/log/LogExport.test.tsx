import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubExport } from "../../core/stub/stub-export";
import { openLog, stubLog } from "./testing";

const withExport = (search: string) => ({ ...stubLog(search), export: createStubExport("normal") });

describe("«Export CSV» of the journal (LG-04, L02)", () => {
  it("exports the run log from «Runs» and gives the focus back to the button", async () => {
    openLog(withExport("state=normal"));
    const button = await screen.findByRole("button", { name: "Export CSV" });
    button.focus();
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: "Export data" });
    expect(await within(dialog).findByRole("heading", { name: "Run log" })).toBeInTheDocument();
    expect(within(dialog).getByRole("checkbox", { name: "Run log" })).toBeChecked();
    expect(within(dialog).getByRole("button", { name: /Period/ })).toHaveTextContent("Last 7 days");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("exports the audit log from «Audit»", async () => {
    openLog(withExport("state=normal&tab=audit"));
    fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    const dialog = await screen.findByRole("dialog", { name: "Export data" });
    expect(await within(dialog).findByRole("heading", { name: "Audit log" })).toBeInTheDocument();
  });

  it("opens at its step in a reference state, as the reference draws it", async () => {
    // The reference's `log-export-done` is the run log's result on either tab.
    openLog(withExport("state=normal&tab=audit&overlay=log-export-done"));
    const done = await screen.findByRole("dialog", { name: "Export finished" });
    expect(done).toHaveTextContent("obsyd-run-events-2026-11-13.csv");
  });
});
