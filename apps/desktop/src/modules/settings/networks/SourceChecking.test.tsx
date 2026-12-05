import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeSettings, openSettings } from "../testing";

/** A check that answers only when the test says so. */
function heldCheck() {
  let answer: (value: { replyMs: number }) => void = () => undefined;
  const settings = fakeSettings();
  vi.mocked(settings.checkSource).mockImplementation(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
  );
  return { settings, answer: (replyMs: number) => answer({ replyMs }) };
}

async function checkBitcoin(settings: ReturnType<typeof fakeSettings>) {
  openSettings("/settings/networks", settings);
  fireEvent.click(await screen.findByRole("button", { name: "Edit Bitcoin" }));
  const dialog = await screen.findByRole("dialog", { name: "Source for Bitcoin" });
  fireEvent.click(within(dialog).getByLabelText("My own RPC"));
  fireEvent.change(within(dialog).getByLabelText("RPC address"), {
    target: { value: "https://mempool.example/api" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Check and save" }));
  await within(dialog).findByRole("button", { name: "Checking…" });
  return dialog;
}

// The reference's `st-net-checking` keeps the fields and «Cancel» on (Z01): the check stores nothing, so leaving it
// is safe; an answer that comes after «Cancel» or a change is not the person's draft and is forgotten in the core.
describe("the source dialog while the core checks (ST-02, Z01)", () => {
  it("keeps the choice, the fields and «Cancel» on", async () => {
    const { settings } = heldCheck();
    const dialog = await checkBitcoin(settings);
    expect(within(dialog).getByLabelText("Default public RPC")).toBeEnabled();
    expect(within(dialog).getByLabelText("RPC address")).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("closes on «Cancel» and forgets the check that answers afterwards", async () => {
    const held = heldCheck();
    const dialog = await checkBitcoin(held.settings);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    held.answer(118);
    await waitFor(() => expect(held.settings.forgetChecked).toHaveBeenCalledOnce());
  });

  it("drops an answer to a draft the person has changed since", async () => {
    const held = heldCheck();
    const dialog = await checkBitcoin(held.settings);
    fireEvent.change(within(dialog).getByLabelText("RPC address"), {
      target: { value: "https://mempool.example/api/v2" },
    });
    held.answer(118);
    await waitFor(() => expect(held.settings.forgetChecked).toHaveBeenCalledOnce());
    expect(within(dialog).queryByText("Works. Replied in 118 ms.")).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Check and save" })).toBeEnabled();
  });
});
