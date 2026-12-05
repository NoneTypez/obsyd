import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { ContextMenu, DropdownMenu, type MenuEntry } from "./Menu";
import { shiftInto } from "./placement";
import { renderUi } from "./testing";

const ITEMS = (onEdit = () => {}): MenuEntry[] => [
  { label: "Edit", icon: "edit", onSelect: onEdit },
  {
    label: "Move to",
    icon: "folder",
    items: [{ label: "Main farm" }, { label: "Pool" }],
  },
  { label: "Copy address", icon: "copy" },
  "separator",
  { label: "Delete", icon: "trash", danger: true },
];

function openRowMenu(onEdit?: () => void) {
  renderUi(
    <DropdownMenu
      trigger={<Button iconOnly icon="more" aria-label="More actions" />}
      items={ITEMS(onEdit)}
    />,
  );
  fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
}

const focused = () => document.activeElement?.textContent;

describe("menu arrow keys (05-Interactions §7)", () => {
  it("opens on the keyboard at the first item; arrows, Home and End move", async () => {
    openRowMenu();
    await waitFor(() => expect(focused()).toBe("Edit"));
    // Radix moves the focus on the next tick.
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    await waitFor(() => expect(focused()).toBe("Move to"));
    fireEvent.keyDown(document.activeElement as Element, { key: "End" });
    await waitFor(() => expect(focused()).toBe("Delete"));
    fireEvent.keyDown(document.activeElement as Element, { key: "Home" });
    await waitFor(() => expect(focused()).toBe("Edit"));
  });

  it("opens a submenu with Right and closes it with Left", async () => {
    openRowMenu();
    await waitFor(() => expect(focused()).toBe("Edit"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    await waitFor(() => expect(focused()).toBe("Move to"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    await waitFor(() => expect(focused()).toBe("Main farm"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowLeft" });
    await waitFor(() => expect(focused()).toBe("Move to"));
  });

  it("closes only the submenu on Escape and keeps the menu (§7 a11y.mjs 12, Z02)", async () => {
    openRowMenu();
    await waitFor(() => expect(focused()).toBe("Edit"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    await waitFor(() => expect(focused()).toBe("Move to"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    await waitFor(() => expect(focused()).toBe("Main farm"));
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    await waitFor(() => expect(screen.getAllByRole("menu")).toHaveLength(1));
    await waitFor(() => expect(focused()).toBe("Move to"));
  });

  it("selects with Enter and marks the dangerous item", async () => {
    const onEdit = vi.fn();
    openRowMenu(onEdit);
    expect(await screen.findByRole("menuitem", { name: "Delete" })).toHaveAttribute(
      "data-danger",
      "",
    );
    await waitFor(() => expect(focused()).toBe("Edit"));
    fireEvent.keyDown(document.activeElement as Element, { key: "Enter" });
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});

describe("a menu stays inside the window (2 x --space-1 from the edge)", () => {
  it("moves in by what sticks out and stays put when it fits", () => {
    expect(shiftInto(730, 893, 900, 8)).toBe(-1);
    expect(shiftInto(100, 200, 900, 8)).toBe(0);
    expect(shiftInto(2, 100, 900, 8)).toBe(6);
    expect(shiftInto(1100, 1250, 1200, 8)).toBe(-58);
  });
});

describe("ContextMenu", () => {
  it("shows the same items on a right click", async () => {
    renderUi(
      <ContextMenu items={ITEMS()}>
        <div>Farm 014</div>
      </ContextMenu>,
    );
    fireEvent.contextMenu(screen.getByText("Farm 014"));
    const names = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(names).toEqual(["Edit", "Move to", "Copy address", "Delete"]);
  });
});

describe("a menu with no items yet", () => {
  it("draws its trigger and never opens, on the button or on a right click", async () => {
    const onOpenChange = vi.fn();
    renderUi(
      <>
        <DropdownMenu
          trigger={<Button iconOnly icon="more" aria-label="More actions" />}
          items={[]}
          onOpenChange={onOpenChange}
        />
        <ContextMenu items={[]} onOpenChange={onOpenChange}>
          <div>Farm 014</div>
        </ContextMenu>
      </>,
    );
    const button = screen.getByRole("button", { name: "More actions" });
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.pointerDown(button, { button: 0, pointerType: "mouse" });
    fireEvent.contextMenu(screen.getByText("Farm 014"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
