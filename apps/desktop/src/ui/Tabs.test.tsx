import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Tabs } from "./Tabs";
import { renderUi } from "./testing";

const TABS = [
  { value: "overview", label: "Overview", content: <p>Overview body</p> },
  { value: "accounts", label: "Accounts", content: <p>Accounts body</p> },
  { value: "notes", label: "Notes", content: <p>Notes body</p> },
];

describe("a controlled tab list (E03)", () => {
  it("stays on the tab the page holds and tells the page which tab was asked for", async () => {
    const asked = vi.fn();
    renderUi(
      <Tabs
        label="Exchange"
        tabs={TABS}
        value="accounts"
        onValueChange={asked}
        panelClassName="x"
      />,
    );
    const notes = screen.getByRole("tab", { name: "Notes" });
    fireEvent.mouseDown(notes, { button: 0 });
    await waitFor(() => expect(asked).toHaveBeenCalledWith("notes"));
    expect(screen.getByRole("tab", { name: "Accounts" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Accounts body");
    expect(screen.getByRole("tabpanel")).toHaveClass("x");
  });
});
