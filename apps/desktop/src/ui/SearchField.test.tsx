import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchField } from "./SearchField";
import { renderUi } from "./testing";

describe("SearchField (the search box of a list toolbar)", () => {
  it("is a named search box whose name is also its placeholder", () => {
    renderUi(
      <SearchField label="Search by label or address" value="" onChange={() => undefined} />,
    );
    const box = screen.getByRole("searchbox", { name: "Search by label or address" });
    expect(box).toHaveAttribute("placeholder", "Search by label or address");
  });

  it("tells every change of the text", () => {
    const change = vi.fn();
    renderUi(<SearchField label="Search" value="" onChange={change} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "farm" } });
    expect(change).toHaveBeenCalledWith("farm");
  });
});
