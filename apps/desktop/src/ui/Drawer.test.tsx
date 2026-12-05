import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Drawer } from "./Drawer";
import { renderUi } from "./testing";

describe("Drawer", () => {
  it("is a dialog on the right in two widths, closed by its button", () => {
    renderUi(
      <Drawer defaultOpen size="lg" title="Add a widget">
        <p>Gallery</p>
      </Drawer>,
    );
    const drawer = screen.getByRole("dialog", { name: "Add a widget" });
    expect(drawer).toHaveAttribute("data-size", "lg");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("can put a mark before the title, a line under it and a fixed part above the scrolling body", () => {
    renderUi(
      <Drawer
        defaultOpen
        title="Farm 014"
        lead={<span data-testid="mark" />}
        subtitle={<span>0x7a3e…f21c</span>}
        top={<p>Total value</p>}
      >
        <p>Tokens</p>
      </Drawer>,
    );
    const drawer = screen.getByRole("dialog", { name: "Farm 014" });
    const order = [...drawer.querySelectorAll("[data-testid=mark], h2, span, p")].map(
      (el) => el.textContent || el.getAttribute("data-testid"),
    );
    expect(order).toEqual(["mark", "Farm 014", "0x7a3e…f21c", "Total value", "Tokens"]);
    expect(screen.getByText("Tokens").parentElement).not.toContainElement(
      screen.getByText("Total value"),
    );
  });
});

describe("Drawer focus", () => {
  it("takes the focus to its first control, unless a still reference shot turns that off", () => {
    const { unmount } = renderUi(
      <Drawer defaultOpen title="Panel">
        <button type="button">Inside</button>
      </Drawer>,
    );
    expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement);
    unmount();
    renderUi(
      <Drawer defaultOpen autoFocus={false} title="Panel">
        <button type="button">Inside</button>
      </Drawer>,
    );
    // No control takes it (no ring in the reference shot), but the box does, so the trap holds (Z02).
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });
});
