import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderUi } from "../testing";
import { Table } from "./Table";

interface Row {
  id: string;
  name: string;
}

describe("a table with a fixed layout (prototype .tbl--fixed, E05)", () => {
  it("gives each column the share of the width it names and keeps the others free", () => {
    renderUi(
      <Table<Row>
        aria-label="Rows"
        layout="fixed"
        columns={[
          { id: "name", header: "Name", cell: (row) => row.name },
          { id: "share", header: "Share", cell: () => "-", width: "22%" },
        ]}
        rows={[{ id: "a", name: "A" }]}
        getRowId={(row) => row.id}
        labels={{
          selectAll: "All",
          row: () => "Row",
          menu: "More",
          selection: "Sel",
          selected: () => "",
        }}
      />,
    );
    expect(screen.getByRole("table")).toHaveAttribute("data-layout", "fixed");
    expect(screen.getByRole("columnheader", { name: "Share" })).toHaveStyle({ width: "22%" });
    expect(screen.getByRole("columnheader", { name: "Name" }).style.width).toBe("");
  });

  it("stands flush with its card when asked (prototype .rn__items, RN04)", () => {
    renderUi(
      <Table<Row>
        aria-label="Rows"
        flush
        columns={[{ id: "name", header: "Name", cell: (row) => row.name }]}
        rows={[{ id: "a", name: "A" }]}
        getRowId={(row) => row.id}
        labels={{
          selectAll: "All",
          row: () => "Row",
          menu: "More",
          selection: "Sel",
          selected: () => "",
        }}
      />,
    );
    expect(screen.getByRole("table").parentElement).toHaveAttribute("data-flush", "");
  });
});
