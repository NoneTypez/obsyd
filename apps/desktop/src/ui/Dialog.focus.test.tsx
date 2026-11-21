import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { renderUi } from "./testing";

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

describe("Dialog opened by a page (W07)", () => {
  it("returns the focus to the named element when nothing triggered it", async () => {
    renderUi(<OpenedByThePage />);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Send" })),
    );
  });
});
