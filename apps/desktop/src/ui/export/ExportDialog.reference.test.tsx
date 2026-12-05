import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExportSet } from "../../core/bindings";
import { createStubExport } from "../../core/stub/stub-export";
import { renderUi } from "../testing";
import { ExportDialog } from "./ExportDialog";

// The export checks of the reference (§7, tools/p2/a11y.mjs 14 and 17) no other test held (Z02).
function open(sets: ExportSet[]) {
  renderUi(<ExportDialog defaultOpen start={{ sets }} />, {
    services: { export: createStubExport("normal") },
  });
}

const gate = () => screen.queryByLabelText("Master password");

describe("ExportDialog against the reference checks (§7, Z02)", () => {
  it("puts the key column last and hides the gate again when it is unticked", async () => {
    open(["wallets"]);
    const panel = await screen.findByRole("region", { name: "Wallets" });
    const boxes = within(panel).getAllByRole("checkbox");
    expect(boxes.at(-1)).toHaveAccessibleName(/Private key/);
    fireEvent.click(within(panel).getByRole("checkbox", { name: /Private key/ }));
    expect(gate()).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("checkbox", { name: /Private key/ }));
    expect(gate()).toBeNull();
  });

  it("ticks the secret column too with «All columns» and opens the gate", async () => {
    open(["wallets"]);
    const panel = await screen.findByRole("region", { name: "Wallets" });
    fireEvent.click(within(panel).getByRole("checkbox", { name: "All columns" }));
    expect(within(panel).getByRole("checkbox", { name: /Private key/ })).toBeChecked();
    expect(gate()).toBeInTheDocument();
  });

  it("lists the networks with their tokens in one cell of the balances column", async () => {
    open(["wallets"]);
    const preview = await screen.findByTestId("export-preview");
    const cell = within(preview).getByText(/ETH 171\.8475/);
    expect(cell).toHaveTextContent(/Ethereum.*ETH 171\.8475.*Arbitrum.*ARB 1980\.2/);
  });

  it("counts two sets and says a folder will be made, before the export", async () => {
    open(["wallets", "balances"]);
    expect(await screen.findByText(/^2 data sets · [\d,]+ rows$/)).toBeInTheDocument();
    expect(screen.getByText(/ask for a folder\. OBSYD creates/)).toBeInTheDocument();
  });

  it("exports the profiles with their three secret columns to the end", async () => {
    open(["profiles"]);
    await screen.findByRole("region", { name: "Profiles" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Include all secret columns" }));
    fireEvent.change(screen.getByLabelText("Master password"), {
      target: { value: "fictional-pass-1234" },
    });
    fireEvent.change(screen.getByLabelText("Type EXPORT to confirm"), {
      target: { value: "EXPORT" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    const done = await screen.findByRole("dialog", { name: "Export finished" });
    expect(done).toHaveTextContent("Profiles");
    expect(done).toHaveTextContent("The files contain secrets in plain text");
  });
});
