import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Segmented } from "./Segmented";
import { renderUi } from "./testing";

const OPTIONS = [
  { value: "all", label: "All" },
  { value: "pool", label: "Pool" },
  { value: "assigned", label: "In profiles" },
] as const;

describe("Segmented (a group of pressed buttons, one at a time)", () => {
  it("is a named group whose chosen button is pressed", () => {
    renderUi(<Segmented label="Owner" value="pool" options={OPTIONS} onChange={() => undefined} />);
    expect(screen.getByRole("group", { name: "Owner" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pool" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
  });

  it("tells the value of the button that was pressed", () => {
    const change = vi.fn();
    renderUi(<Segmented label="Owner" value="all" options={OPTIONS} onChange={change} />);
    fireEvent.click(screen.getByRole("button", { name: "In profiles" }));
    expect(change).toHaveBeenCalledWith("assigned");
  });
});
