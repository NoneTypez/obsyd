import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ExportError, ExportSet } from "../../core/bindings";
import type { ExportService } from "../../core/export-service";
import { createStubExport } from "../../core/stub/stub-export";
import { renderUi } from "../testing";
import { ExportDialog } from "./ExportDialog";
import type { ExportScope } from "./export-state";

/** The stub export with spies on the place and the run, so the order of the calls can be read. */
function spiedExport(overrides: Pick<Partial<ExportService>, "pickPlace" | "run"> = {}) {
  const base = createStubExport("normal");
  const pickPlace = vi.fn(overrides.pickPlace ?? base.pickPlace);
  const run = vi.fn(overrides.run ?? base.run);
  return { ...base, pickPlace, run };
}

function open(service: ExportService, sets: ExportSet[], scope?: ExportScope) {
  renderUi(<ExportDialog defaultOpen start={{ sets }} {...(scope ? { scope } : {})} />, {
    services: { export: service },
  });
}

const exportButton = () => screen.findByRole("button", { name: "Export" });

describe("ExportDialog: the order of the calls and the result", () => {
  it("asks for the place first, then exports, then shows the file, rows and columns", async () => {
    const service = spiedExport();
    open(service, ["wallets"], { set: "wallets", ids: ["w0", "w1", "w2"] });
    expect(await screen.findByText("3 selected wallets")).toBeInTheDocument();
    fireEvent.click(await exportButton());
    const done = await screen.findByRole("dialog", { name: "Export finished" });
    expect(service.pickPlace).toHaveBeenCalledWith(["wallets"]);
    expect(service.pickPlace.mock.invocationCallOrder[0]).toBeLessThan(
      service.run.mock.invocationCallOrder[0] ?? 0,
    );
    expect(service.run.mock.calls[0]?.[0].sets[0]?.rows).toEqual(["w0", "w1", "w2"]);
    expect(done).toHaveTextContent("obsyd-wallets-2026-11-13.csv");
    expect(done).toHaveTextContent("Wallets");
    expect(done).toHaveTextContent(
      "address, network, label, profile, balances, value_usd, updated",
    );
    expect(within(done).queryByText(/secrets in plain text/)).toBeNull();
  });

  it("changes nothing when the system dialog is closed", async () => {
    const service = spiedExport({ pickPlace: async () => null });
    open(service, ["wallets"]);
    fireEvent.click(await exportButton());
    await waitFor(() => expect(service.pickPlace).toHaveBeenCalled());
    expect(service.run).not.toHaveBeenCalled();
    expect(await exportButton()).toBeEnabled();
    expect(screen.queryByRole("dialog", { name: "Export finished" })).toBeNull();
  });

  it("shows a wrong password under its field and does not ask for the place again", async () => {
    const service = spiedExport();
    open(service, ["wallets"]);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Private key/ }));
    fireEvent.change(screen.getByLabelText("Master password"), { target: { value: "wrong-1" } });
    fireEvent.change(screen.getByLabelText("Type EXPORT to confirm"), {
      target: { value: "EXPORT" },
    });
    fireEvent.click(await exportButton());
    expect(await screen.findByText("Wrong password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Master password")).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(screen.getByLabelText("Master password"), {
      target: { value: "fictional-pass-1234" },
    });
    fireEvent.click(await exportButton());
    const done = await screen.findByRole("dialog", { name: "Export finished" });
    expect(service.pickPlace).toHaveBeenCalledTimes(1);
    expect(done).toHaveTextContent("The files contain secrets in plain text");
  });

  it.each<ExportError>(["Storage", "Damaged", "PlaceMismatch"])(
    "words a refusal %s with the one catalog sentence",
    async (error) => {
      const service = spiedExport({ run: () => Promise.reject(error) });
      open(service, ["wallets"]);
      fireEvent.click(await exportButton());
      expect(
        await screen.findByText(
          "The file was not written. Nothing was saved. Try again or choose another place.",
        ),
      ).toBeInTheDocument();
    },
  );

  it("names the folder and lists a file per set when several sets go out", async () => {
    const service = spiedExport();
    open(service, ["wallets", "settings"]);
    expect(await screen.findByText(/OBSYD creates obsyd-export-2026-11-13/)).toBeInTheDocument();
    fireEvent.click(await exportButton());
    const done = await screen.findByRole("dialog", { name: "Export finished" });
    expect(done).toHaveTextContent("obsyd-export-2026-11-13/");
    const files = within(done).getByRole("list");
    expect(
      within(files)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["obsyd-wallets-2026-11-13.csv", "obsyd-settings-2026-11-13.csv"]);
  });
});
