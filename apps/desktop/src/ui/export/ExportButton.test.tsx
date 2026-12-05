import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubExport } from "../../core/stub/stub-export";
import { renderUi } from "../testing";
import { ExportButton } from "./ExportButton";

const services = { export: createStubExport("normal") };
const ticked = async () => {
  const list = await screen.findByRole("list", { name: "Data sets" });
  return within(list)
    .getAllByRole("checkbox")
    .filter((box) => (box as HTMLInputElement).checked)
    .map((box) => box.getAttribute("aria-label"));
};

describe("ExportButton (O02)", () => {
  it("opens the export dialog with the set of its table ticked, and nothing before the click", async () => {
    renderUi(<ExportButton start={{ sets: ["runs"], focus: "runs" }} />, { services });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await ticked()).toEqual(["Runs"]);
    expect(await screen.findByText("1 data set · 35 rows")).toBeInTheDocument();
  });

  it("takes its own label and kind", () => {
    renderUi(<ExportButton kind="primary" label="Export everything" start={{ sets: [] }} />, {
      services,
    });
    expect(screen.getByRole("button", { name: "Export everything" })).toBeInTheDocument();
  });

  it("stands open at a reference state's step without a click", async () => {
    renderUi(
      <ExportButton
        start={{ sets: ["plugins"] }}
        still={{ start: { sets: ["projects"], focus: "projects" }, submit: false }}
      />,
      { services },
    );
    expect(await ticked()).toEqual(["Projects"]);
  });

  it("gives the focus back to the button when the dialog closes", async () => {
    renderUi(<ExportButton start={{ sets: ["plugins"] }} />, { services });
    const button = screen.getByRole("button", { name: "Export CSV" });
    fireEvent.click(button);
    await ticked();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("forgets the reference state once closed: the next click ticks the table's own set", async () => {
    renderUi(
      <ExportButton
        start={{ sets: ["plugins"] }}
        still={{ start: { sets: ["projects"] }, submit: false }}
      />,
      { services },
    );
    await ticked();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await ticked()).toEqual(["Plugins"]);
  });
});
