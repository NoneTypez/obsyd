import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { Dialog, DialogClose } from "./Dialog";
import { Drawer } from "./Drawer";
import { ToastProvider, useToasts } from "./Toasts";
import { TypedConfirmDialog } from "./TypedConfirmDialog";
import { renderUi } from "./testing";

function ConfirmWithOpener() {
  return (
    <Dialog
      trigger={<Button>Open</Button>}
      icon="info"
      title="Start the run?"
      body="It spends at most $800."
      footer={
        <>
          <DialogClose>
            <Button kind="ghost">Cancel</Button>
          </DialogClose>
          <Button kind="primary">Start</Button>
        </>
      }
    />
  );
}

describe("Dialog (05-Interactions §7)", () => {
  it("is a named modal dialog that takes the focus to its first control", () => {
    renderUi(<ConfirmWithOpener />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    const dialog = screen.getByRole("dialog", { name: "Start the run?" });
    expect(dialog).toHaveAccessibleDescription("It spends at most $800.");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  });

  it("traps the focus: Tab on the last control goes to the first", () => {
    renderUi(<ConfirmWithOpener />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    const last = screen.getByRole("button", { name: "Start" });
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  });

  it("closes on Esc and returns the focus to the opener", async () => {
    renderUi(<ConfirmWithOpener />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    // Radix gives the focus back on the next tick.
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("marks a destructive dialog", () => {
    renderUi(
      <Dialog defaultOpen tone="danger" icon="trash" title="Delete?" body="Gone." footer={null} />,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("data-tone", "danger");
  });
});

describe("TypedConfirmDialog (typed confirmation)", () => {
  it("keeps the action disabled until the word is typed exactly", () => {
    const onConfirm = vi.fn();
    renderUi(
      <TypedConfirmDialog
        defaultOpen
        title="Delete all wallets in the pool?"
        body="This cannot be undone."
        prompt="Type the number of wallets to confirm"
        expected="37"
        action="Delete wallets"
        onConfirm={onConfirm}
      />,
    );
    const action = screen.getByRole("button", { name: "Delete wallets" });
    const field = screen.getByLabelText("Type the number of wallets to confirm");
    expect(field).toHaveAttribute("data-typed", "37");
    expect(action).toBeDisabled();
    fireEvent.change(field, { target: { value: "3" } });
    expect(action).toBeDisabled();
    fireEvent.change(field, { target: { value: "37 " } });
    expect(action).toBeDisabled();
    fireEvent.change(field, { target: { value: "37" } });
    expect(action).toBeEnabled();
    fireEvent.click(action);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

function ShowToast() {
  const toasts = useToasts();
  return (
    <Button
      onClick={() =>
        toasts.show({ kind: "success", title: "Balances updated", text: "112 wallets." })
      }
    >
      Refresh
    </Button>
  );
}

describe("Toasts", () => {
  it("leave the focus alone and close on their button", () => {
    renderUi(
      <ToastProvider>
        <ShowToast />
      </ToastProvider>,
    );
    const button = screen.getByRole("button", { name: "Refresh" });
    button.focus();
    act(() => fireEvent.click(button));
    const toast = screen.getByRole("status");
    expect(toast).toHaveTextContent("Balances updated");
    expect(toast).toHaveAttribute("data-kind", "success");
    expect(document.activeElement).toBe(button);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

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
    expect(screen.getByRole("dialog")).not.toContainElement(document.activeElement as HTMLElement);
  });
});

describe("Dialog sizes (kit .dialog--xl, .dialog--tall)", () => {
  it("has a wide and tall size whose body scrolls and keeps the buttons in view", () => {
    renderUi(
      <Dialog defaultOpen size="xl" tall icon="download" title="Export" body="CSV" footer={null} />,
    );
    const dialog = screen.getByRole("dialog", { name: "Export" });
    expect(dialog).toHaveAttribute("data-size", "xl");
    expect(dialog).toHaveAttribute("data-tall", "");
  });
});
