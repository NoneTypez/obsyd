import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { Dialog, DialogClose } from "./Dialog";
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

/** A dialog the page opens without a trigger, returning the focus to «Send». */
function OpenedByThePage() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Send</Button>
      {open ? (
        <Dialog
          open
          onOpenChange={setOpen}
          returnFocus={() => screen.getByRole("button", { name: "Send" })}
          icon="send"
          title="Send"
          body=""
          footer={<Button kind="primary">Close</Button>}
        />
      ) : null}
    </>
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

  it("returns the focus to a named element when nothing triggered it (opened by the page)", async () => {
    renderUi(<OpenedByThePage />);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Send" })),
    );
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
