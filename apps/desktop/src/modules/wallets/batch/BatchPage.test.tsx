import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeBatch, open, REQUEST, state } from "./batch.testing";

describe("the batch screen (B01)", () => {
  it("previews the transfer of the dialog, runs it dry and sends it once the number is typed", async () => {
    const batch = fakeBatch();
    open(batch);
    expect(await screen.findByText("Farm 001 · EVM")).toBeTruthy();
    expect(screen.getByText("No exchange address for this wallet")).toBeTruthy();
    expect(batch.preview).toHaveBeenCalledWith(REQUEST);
    fireEvent.click(screen.getByRole("button", { name: "Run dry run" }));
    expect(await screen.findByText("Dry run: 2 of 3 operations passed.")).toBeTruthy();
    expect(screen.getAllByText("Simulated")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /Confirm and send/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Send 3 transactions?");
    const send = screen.getByRole("button", { name: "Send" });
    expect(send.hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Type the number of transactions to confirm"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(batch.start).toHaveBeenCalledWith(REQUEST, 3));
    expect(
      await screen.findByText("1 operation failed. Retry it or close the batch."),
    ).toBeTruthy();
    expect(screen.getByText("The RPC node did not answer")).toBeTruthy();
  });

  it("retries the failed operations after their number is typed", async () => {
    const batch = fakeBatch({
      state: vi.fn(async () => state(["confirmed", "failed", "confirmed"], "partial")),
    });
    open(batch);
    fireEvent.click(await screen.findByRole("button", { name: "Run dry run" }));
    fireEvent.click(await screen.findByRole("button", { name: /Confirm and send/ }));
    fireEvent.change(await screen.findByLabelText("Type the number of transactions to confirm"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry failed" }));
    expect((await screen.findByRole("dialog")).textContent).toContain("Send 1 transactions?");
    fireEvent.change(screen.getByLabelText("Type the number of transactions to confirm"), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(batch.resume).toHaveBeenCalledWith(1));
    expect(await screen.findByText("All operations are confirmed.")).toBeTruthy();
  });

  it("cancels a running queue", async () => {
    const batch = fakeBatch({
      start: vi.fn(async () => state(["confirmed", "signing", "queued"], "running")),
    });
    open(batch);
    fireEvent.click(await screen.findByRole("button", { name: "Run dry run" }));
    fireEvent.click(await screen.findByRole("button", { name: /Confirm and send/ }));
    fireEvent.change(await screen.findByLabelText("Type the number of transactions to confirm"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel batch" }));
    expect(batch.cancel).toHaveBeenCalled();
  });
});
