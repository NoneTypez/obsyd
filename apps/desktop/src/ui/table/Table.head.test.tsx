import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderUi } from "../testing";
import { Table } from "./Table";

interface Row {
  id: string;
  name: string;
}

const LABELS = {
  selectAll: "All",
  row: () => "Row",
  menu: "More",
  selection: "Sel",
  selected: () => "",
};

describe("a header the page draws itself (the journal's time, L01)", () => {
  it("puts the page's control in the header and says the order the core reads in", () => {
    renderUi(
      <Table<Row>
        aria-label="Rows"
        columns={[
          {
            id: "time",
            header: "Time",
            head: { content: <button type="button">Time</button>, sort: "descending" },
            cell: (row) => row.name,
          },
          { id: "name", header: "Name", cell: (row) => row.name },
        ]}
        rows={[{ id: "a", name: "A" }]}
        getRowId={(row) => row.id}
        labels={LABELS}
      />,
    );
    const head = screen.getByRole("columnheader", { name: "Time" });
    expect(head.getAttribute("aria-sort")).toBe("descending");
    expect(screen.getByRole("button", { name: "Time" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Name" }).getAttribute("aria-sort")).toBeNull();
  });
});
