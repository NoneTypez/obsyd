import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createStubExport } from "../../core/stub/stub-export";
import { renderUi } from "../testing";
import { ExportDialog } from "./ExportDialog";

// The period of the journal's sets (L02, prototype exports.js `periodField`): a field under the scope, the last seven
// days first; the preview is asked again for the period chosen, and the export goes with it.

function spied() {
  const base = createStubExport("normal");
  return { ...base, preview: vi.fn(base.preview), run: vi.fn(base.run) };
}

describe("ExportDialog: the period of a set with a time", () => {
  it("offers the period of the run log, asks the preview for it and exports with it", async () => {
    const service = spied();
    renderUi(<ExportDialog defaultOpen start={{ sets: ["run_events"] }} />, {
      services: { export: service },
    });
    const field = await screen.findByRole("button", { name: /Period/ });
    expect(field).toHaveTextContent("Last 7 days");
    await waitFor(() =>
      expect(service.preview).toHaveBeenLastCalledWith({
        sets: expect.arrayContaining([{ set: "run_events", period: "week" }]),
      }),
    );
    fireEvent.pointerDown(field, { button: 0, pointerType: "mouse" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "All time" }));
    await waitFor(() => expect(field).toHaveTextContent("All time"));
    await waitFor(() =>
      expect(service.preview).toHaveBeenLastCalledWith({
        sets: expect.arrayContaining([{ set: "run_events" }]),
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await screen.findByRole("dialog", { name: "Export finished" });
    expect(service.run.mock.calls[0]?.[0].sets[0]).not.toHaveProperty("period");
  });

  it("has no period for a set without a time", async () => {
    renderUi(<ExportDialog defaultOpen start={{ sets: ["wallets"] }} />, {
      services: { export: createStubExport("normal") },
    });
    await screen.findByRole("button", { name: "Export" });
    expect(screen.queryByRole("button", { name: /Period/ })).toBeNull();
  });
});
